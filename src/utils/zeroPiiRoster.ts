import { normalizeClassLabel } from "./classGrouping";

const ZERO_PII_SYNTHETIC_DOMAIN = "anonimo.zeropii.local";
const ZERO_PII_SESSION_STORAGE_KEY = "ea_zeropii_unlocked_rosters_v1";
const ZERO_PII_VAULT_FORMAT = "ea-zeropii-vault-v1";
const ZERO_PII_PBKDF2_ITERATIONS = 210_000;

export interface ZeroPiiStudentEntry {
  code: string;
  fullName: string;
  note?: string;
}

export interface ZeroPiiClassRoster {
  id: string;
  className: string;
  schoolYear: string;
  createdAt: string;
  updatedAt: string;
  entries: ZeroPiiStudentEntry[];
}

export interface ZeroPiiVaultPayload {
  version: 1;
  exportedAt: string;
  rosters: ZeroPiiClassRoster[];
}

export interface EncryptedZeroPiiVaultFile {
  format: typeof ZERO_PII_VAULT_FORMAT;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  exportedAt: string;
  classesCount: number;
  studentsCount: number;
}

export interface ZeroPiiResolvedEntry {
  code: string;
  fullName: string;
  className: string;
  note?: string;
}

export function getDefaultSchoolYear(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return month >= 8 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

export function normalizeZeroPiiCode(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9_-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 24);
}

export function isValidZeroPiiCode(code: string): boolean {
  return /^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(normalizeZeroPiiCode(code));
}

export function inferClassFromZeroPiiCode(rawCode: string): string {
  const clean = normalizeZeroPiiCode(rawCode);
  const match = clean.match(/^([A-Z0-9]{2,12})-\d{1,3}$/);
  if (!match) return "";
  return normalizeClassLabel(match[1]);
}

export function buildZeroPiiSyntheticEmail(rawCode: string): string {
  const clean = normalizeZeroPiiCode(rawCode);
  if (!clean) return "";
  return `${clean.toLowerCase()}@${ZERO_PII_SYNTHETIC_DOMAIN}`;
}

export function isZeroPiiSyntheticEmail(email?: string | null): boolean {
  const clean = String(email || "").trim().toLowerCase();
  return clean.endsWith(`@${ZERO_PII_SYNTHETIC_DOMAIN}`);
}

export function isZeroPiiSubmission(sub?: { Zero_PII?: boolean; Email?: string | null } | null): boolean {
  if (!sub) return false;
  return Boolean(sub.Zero_PII) || isZeroPiiSyntheticEmail(sub.Email);
}

export function extractZeroPiiCodeFromEntity(entity?: {
  Zero_PII?: boolean;
  Pseudo_Id?: string | null;
  Email?: string | null;
  studentEmail?: string | null;
  Nome?: string | null;
  studentName?: string | null;
} | null): string | null {
  if (!entity) return null;
  const email = String(entity.Email || entity.studentEmail || "").trim().toLowerCase();
  const isZero = Boolean(entity.Zero_PII) || isZeroPiiSyntheticEmail(email);
  if (!isZero) return null;

  const pseudo = normalizeZeroPiiCode(String(entity.Pseudo_Id || ""));
  if (isValidZeroPiiCode(pseudo) && !pseudo.startsWith("STU-")) {
    return pseudo;
  }
  if (isZeroPiiSyntheticEmail(email)) {
    const localPart = email.split("@")[0] || "";
    const fromEmail = normalizeZeroPiiCode(localPart);
    if (isValidZeroPiiCode(fromEmail)) return fromEmail;
  }
  const rawName = String(entity.Nome || entity.studentName || "");
  const nameMatch = rawName.match(/(?:studente|codice)\s+([A-Za-z0-9_-]{2,24})/i);
  if (nameMatch) {
    const fromName = normalizeZeroPiiCode(nameMatch[1]);
    if (isValidZeroPiiCode(fromName)) return fromName;
  }
  return pseudo || null;
}

/**
 * Canonical grouping key for aggregating multiple submissions by the same student.
 * For Zero-PII submissions, uses the active Zero-PII code (`Pseudo_Id` first) rather than
 * the original synthetic email so teacher code reassignments merge accurately under one student.
 */
export function getSubmissionStudentGroupKey(entity?: {
  id?: string;
  Zero_PII?: boolean;
  Pseudo_Id?: string | null;
  Email?: string | null;
  studentEmail?: string | null;
  Nome?: string | null;
  studentName?: string | null;
} | null): string {
  if (!entity) return "anonimo";
  const zpCode = extractZeroPiiCodeFromEntity(entity);
  if (zpCode) {
    return `zeropii:${zpCode}`;
  }
  const cleanEmail = String(entity.Email || entity.studentEmail || "").trim().toLowerCase();
  if (cleanEmail) return cleanEmail;
  const cleanName = String(entity.Nome || entity.studentName || "").trim().toLowerCase();
  if (cleanName) return cleanName;
  return String(entity.id || "anonimo");
}

/**
 * Formats a submission/live-student identifier cleanly for UI rows and CSV exports:
 * never exposes the synthetic `@anonimo.zeropii.local` domain, returning the clean
 * Zero-PII code (optionally prefixed for UI badges) instead.
 */
export function formatSubmissionEmailOrCode(
  entity?: {
    Zero_PII?: boolean;
    Pseudo_Id?: string | null;
    Email?: string | null;
    studentEmail?: string | null;
    Nome?: string | null;
    studentName?: string | null;
  } | null,
  options?: { prefix?: string }
): string {
  if (!entity) return "";
  const zpCode = extractZeroPiiCodeFromEntity(entity);
  if (zpCode) {
    return `${options?.prefix ?? ""}${zpCode}`;
  }
  return String(entity.Email || entity.studentEmail || "").trim();
}

/**
 * Checks whether a Zero-PII submission currently belongs to a given student code,
 * respecting teacher code reassignments (`Pseudo_Id` takes precedence over original synthetic email).
 */
export function doesSubmissionBelongToZeroPiiCode(
  entity: {
    Zero_PII?: boolean;
    Pseudo_Id?: string | null;
    Email?: string | null;
    studentEmail?: string | null;
    Nome?: string | null;
    studentName?: string | null;
  } | null | undefined,
  expectedCode: string
): boolean {
  const target = normalizeZeroPiiCode(expectedCode);
  if (!target || !entity) return false;
  const activeCode = extractZeroPiiCodeFromEntity(entity);
  if (activeCode) return activeCode === target;
  const synthetic = buildZeroPiiSyntheticEmail(target);
  return String(entity.Email || entity.studentEmail || "").trim().toLowerCase() === synthetic;
}

const ROSTER_HEADER_WORDS = new Set([
  "cognome",
  "nome",
  "alunno",
  "alunni",
  "studente",
  "studenti",
  "nominativo",
  "nominativi",
  "cognome e nome",
  "nome e cognome",
  "elenco",
  "elenco alunni",
  "elenco studenti",
  "classe",
  "sezione",
  "email",
  "e-mail",
  "mail",
  "posta",
  "indirizzo email",
  "indirizzo mail",
  "n",
  "n.",
  "nr",
  "nr.",
  "num",
  "num.",
  "id",
  "codice",
]);

const INLINE_EMAIL_REGEX = /[\(\[<]?\b[A-Za-z0-9._'%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b[\)\]>]?/g;
const SCHOOL_YEAR_ONLY_REGEX = /^(?:anno\s+scolastico|a\.?\s*s\.?)\s*[:\-–—]?\s*\d{2,4}\s*[/\-]\s*\d{2,4}$/i;
const SECTION_DIVIDER_REGEX =
  /^(?:classi\s+(?:prime|seconde|terze|quarte|quinte|[1-5][°ªº^]?)(?:\s*\([^)]*\))?|(?:docente|estrazione|fonte|istituto|scuola)\s*:.*|pagina\s+\d+(?:\s*(?:di|\/)\s*\d+)?)$/i;
const WORKSPACE_CLASS_GROUP_REGEX = /^([1-5]\s*[°ªº^]?\s*[A-Z]{1,3})_([A-Za-z0-9_]+)$/i;
const SCHOOL_TRACK_WORDS = new Set([
  "inf", "sia", "afm", "tur", "les", "cat", "mec", "ele", "mod", "ling", "sci", "sc", "cl", "ls", "lc",
  "rim", "mat", "chi", "bio", "agr", "ott", "odo", "soc", "enog", "sala", "acc", "art", "mus", "cor",
  "it", "ip", "ips", "itt", "ite", "iti", "itc", "lsa", "osa", "bio", "eco", "tec", "pro", "com",
  "informatica", "meccanica", "meccatronica", "elettronica", "elettrotecnica", "chimica", "biotecnologie",
  "liceo", "scientifico", "classico", "linguistico", "artistico", "musicale", "coreutico", "sportivo",
  "scienze", "umane", "applicate", "economico", "sociale", "turismo", "turistico", "finanza", "marketing",
  "amministrazione", "sistemi", "informativi", "aziendali", "relazioni", "internazionali", "costruzioni",
  "ambiente", "territorio", "grafica", "comunicazione", "moda", "agraria", "enogastronomia", "alberghiero",
  "socio", "sanitario", "servizi", "commerciali", "manutenzione", "assistenza", "tecnica", "energia",
  "trasporti", "logistica", "aeronautica", "nautica", "sezione", "corso", "indirizzo", "serale", "diurno",
  "primaria", "secondaria", "media", "infanzia", "biennio", "triennio", "e", "del", "della", "dei", "di",
]);
const STANDALONE_CLASS_CORE_REGEX =
  /^([1-5](?:\s*[°ªº^]|\s*[ao](?=\s+[A-Z]))?\s*[A-Z]{1,3})(?:(?:\s*[-–—/,]\s*|\s+)(.+))?$/i;
const ROMAN_CLASS_CORE_REGEX = /^((?:I{1,3}|IV|V)\s*[°ªº^]?\s*[A-Z]{1,3})(?:\s+(.+))?$/;
const ITALIAN_ORDINAL_CLASS_REGEX =
  /^(prima|seconda|terza|quarta|quinta)\s+([A-Z]{1,3})(?:\s+(.+))?$/i;

const ITALIAN_ORDINAL_TO_DIGIT: Record<string, string> = {
  prima: "1",
  seconda: "2",
  terza: "3",
  quarta: "4",
  quinta: "5",
};

function isSchoolTrackSuffix(suffix: string | undefined): boolean {
  if (!suffix || !suffix.trim()) return true;
  const tokens = suffix
    .trim()
    .split(/[\s\-–—/,()]+/)
    .filter(Boolean);
  if (tokens.length === 0 || tokens.length > 4) return false;
  return tokens.every((tok) => {
    const lower = tok.toLowerCase();
    if (SCHOOL_TRACK_WORDS.has(lower)) return true;
    // Allow short ALL-CAPS acronym codes (e.g. "INF", "SIA", "BT", "IPIA")
    if (/^[A-Z]{2,5}$/.test(tok)) return true;
    return false;
  });
}

function matchesStandaloneClassPattern(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.includes("@") || trimmed.length > 48) return false;
  if (WORKSPACE_CLASS_GROUP_REGEX.test(trimmed)) return true;
  const numMatch = trimmed.match(STANDALONE_CLASS_CORE_REGEX);
  if (numMatch) return isSchoolTrackSuffix(numMatch[2]);
  const romMatch = trimmed.match(ROMAN_CLASS_CORE_REGEX);
  if (romMatch) return isSchoolTrackSuffix(romMatch[2]);
  const ordMatch = trimmed.match(ITALIAN_ORDINAL_CLASS_REGEX);
  if (ordMatch) return isSchoolTrackSuffix(ordMatch[3]);
  return false;
}

function stripCsvQuotes(cell: string): string {
  const t = cell.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1).replace(/""/g, '"').trim();
  }
  return t;
}

function stripInlineEmailsFromText(value: string): { text: string; removedCount: number } {
  let removedCount = 0;
  const cleaned = value
    .replace(INLINE_EMAIL_REGEX, () => {
      removedCount += 1;
      return " ";
    })
    .replace(/\(\s*\)|\[\s*\]|<\s*>/g, " ")
    .replace(/[\s\-–—:|/]+$/g, "")
    .replace(/^[\s\-–—:|/]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return { text: cleaned, removedCount };
}

function cleanStudentNameToken(raw: string): { name: string; removedEmails: number } {
  let clean = stripCsvQuotes(raw);
  const emailRes = stripInlineEmailsFromText(clean);
  clean = emailRes.text;
  // Strip optional leading numbering (e.g. "1. ", "02) ", "3 - ", "- ", "• ")
  clean = clean.replace(/^(?:\d{1,3}\s*[.):\-–]\s*|[-•*]\s+)/, "").trim();
  clean = clean.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean || ROSTER_HEADER_WORDS.has(clean.toLowerCase()) || SCHOOL_YEAR_ONLY_REGEX.test(clean)) {
    return { name: "", removedEmails: emailRes.removedCount };
  }
  if (/^\d{1,4}[.)]?$/.test(clean)) {
    return { name: "", removedEmails: emailRes.removedCount };
  }
  return { name: clean.length >= 2 ? clean : "", removedEmails: emailRes.removedCount };
}

function detectDelimiter(line: string): string | null {
  if (line.includes("\t")) return "\t";
  if (line.includes(";")) return ";";
  if (line.includes("|")) return "|";
  if (line.includes(",")) return ",";
  return null;
}

function normalizeParsedClassCandidate(raw: string): string {
  let cleaned = String(raw || "")
    .trim()
    .replace(/^[#*•\-–—=:\s]+|[#*•\-–—=:\s]+$/g, "")
    .replace(/^(?:classe|sezione|cl\.?|sez\.?|corso|gruppo)\s*[:\-–—.]?\s*/i, "")
    .replace(/\s*\(\s*\d+\s*(?:alunni|studenti)?\s*\)\s*$/i, "")
    .replace(/\s*\(\s*(?:a\.?\s*s\.?\s*)?\d{2,4}\s*[/\-]\s*\d{2,4}\s*\)\s*$/i, "")
    .replace(
      /\s*[-–—|,]?\s*(?:a\.?\s*s\.?|anno\s+scolastico)\s*[:\-–—]?\s*\d{2,4}\s*[/\-]\s*\d{2,4}.*$/i,
      ""
    )
    .replace(/\s*[-–—|]\s*\d{4}\s*[/\-]\s*\d{2,4}.*$/i, "")
    .replace(/\s*[-–—|:]\s*(?:elenco(?:\s+(?:alunni|studenti))?|alunni|studenti)\s*$/i, "")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Google Workspace / Classroom group labels: e.g. "1AO_RELIGIONE", "2AIO_IRC", "5IA_RELIGIONE_CATTOLICA" -> "1AO", "2AIO", "5IA"
  // Keep known school-track suffixes (e.g. "1A_INF" -> "1A INF") while stripping subject tags ("_RELIGIONE", "_IRC", ...)
  const wsMatch = cleaned.match(WORKSPACE_CLASS_GROUP_REGEX);
  if (wsMatch) {
    const baseClass = wsMatch[1];
    const suffixParts = wsMatch[2].split(/_+/).filter(Boolean);
    const keepTrack =
      suffixParts.length > 0 &&
      suffixParts.length <= 2 &&
      suffixParts.every((p) => SCHOOL_TRACK_WORDS.has(p.toLowerCase()));
    cleaned = keepTrack ? `${baseClass} ${suffixParts.join(" ")}` : baseClass;
  }

  // Normalize lowercase Italian ordinal "3a B" / "1o A" -> "3B" / "1A"
  // (never touch uppercase "1A INF" or known track suffixes like "1a INF")
  cleaned = cleaned.replace(/^([1-5])[ao]\s+([A-Z]{1,3})\b/, (full, digit: string, sec: string) =>
    SCHOOL_TRACK_WORDS.has(sec.toLowerCase()) ? full : `${digit}${sec}`
  );

  // Normalize Italian ordinal word ("Terza B INF" -> "3B INF")
  const ordMatch = cleaned.match(ITALIAN_ORDINAL_CLASS_REGEX);
  if (ordMatch) {
    const digit = ITALIAN_ORDINAL_TO_DIGIT[ordMatch[1].toLowerCase()];
    if (digit) {
      cleaned = `${digit}${ordMatch[2]}${ordMatch[3] ? ` ${ordMatch[3]}` : ""}`;
    }
  }

  return normalizeClassLabel(cleaned);
}

function isPlausibleClassToken(raw: string): boolean {
  const trimmed = raw
    .trim()
    .replace(/^(?:classe|sezione|cl\.?|sez\.?)\s*[:\-–—.]?\s*/i, "")
    .trim();
  if (!trimmed || trimmed.includes("@") || trimmed.length > 36) return false;
  if (matchesStandaloneClassPattern(trimmed)) return true;
  if (/^sez\.?\s*[A-Z0-9]{1,6}$/i.test(trimmed)) return true;
  return false;
}

function isHeadingMetaCell(cell: string): boolean {
  const t = cell.trim();
  if (!t) return true;
  if (SCHOOL_YEAR_ONLY_REGEX.test(t)) return true;
  if (/^\d{4}\s*[/\-]\s*\d{2,4}$/.test(t)) return true;
  if (/^\(?\d{1,3}\s*(?:alunni|studenti)\)?$/i.test(t)) return true;
  if (/^(?:elenco(?:\s+(?:alunni|studenti))?|alunni|studenti|indirizzo\s+.+)$/i.test(t)) return true;
  return false;
}

function extractClassLabelFromHeadingLine(line: string): string | null {
  const raw = line
    .trim()
    .replace(/^[#*•\-–—=\s]+|[#*•\-–—=:\s]+$/g, "")
    .trim();
  if (!raw || raw.includes("@")) return null;

  // Handle multi-column heading rows inside tables (tab / semicolon / pipe only — NOT comma,
  // because headings like "Classe 3B, Informatica" contain a comma!)
  const tableDelim = raw.includes("\t")
    ? "\t"
    : raw.includes(";")
    ? ";"
    : raw.includes("|")
    ? "|"
    : null;
  if (tableDelim) {
    const cells = raw.split(tableDelim).map(stripCsvQuotes).filter(Boolean);
    if (cells.length === 2 && /^(?:classe|sezione|cl\.?|sez\.?|corso|gruppo)$/i.test(cells[0])) {
      const norm = normalizeParsedClassCandidate(cells[1]);
      return norm.length >= 2 && norm.length <= 36 ? norm : null;
    }
    // Single-heading row inside a table where extra cells are just A.S. / count / metadata
    if (cells.length >= 2 && cells.slice(1).every(isHeadingMetaCell)) {
      return extractClassLabelFromHeadingLine(cells[0]);
    }
    if (cells.length > 1) return null;
  }

  // Case 1: Explicit heading prefix ("Classe 3B", "Classe: 4ª A Informatica - A.S. 2026/2027", "Elenco alunni 2C")
  const explicitMatch = raw.match(
    /^(?:classe|sezione|cl\.?|sez\.?|corso|gruppo|elenco(?:\s+(?:degli\s+)?(?:alunni|studenti))?(?:\s+(?:della\s+)?classe)?|lista(?:\s+(?:alunni|studenti))?(?:\s+(?:della\s+)?classe)?|(?:alunni|studenti)(?:\s+(?:della\s+)?classe)?)\s*[:\-–—.]?\s*(.+)$/i
  );
  if (explicitMatch) {
    const rawCandidate = explicitMatch[1].trim();
    if (!rawCandidate || ROSTER_HEADER_WORDS.has(rawCandidate.toLowerCase())) return null;
    const norm = normalizeParsedClassCandidate(rawCandidate);
    if (!norm || norm.length < 2 || norm.length > 36) return null;
    if (norm.split(/\s+/).length > 5) return null;
    if (
      /\d/.test(norm) ||
      /^[A-Z]{1,3}$/.test(norm) ||
      /^(?:I{1,3}|IV|V)\s*[A-Z]{1,3}/.test(norm)
    ) {
      return norm;
    }
    return null;
  }

  // Case 2: Standalone class line ("3B", "4ª A INF", "3º B Informatica", "2^C - Liceo", "III B", "Terza A")
  const stripped = raw
    .replace(/\s*\(\s*\d+\s*(?:alunni|studenti)?\s*\)\s*$/i, "")
    .replace(/\s*\(\s*(?:a\.?\s*s\.?\s*)?\d{2,4}\s*[/\-]\s*\d{2,4}\s*\)\s*$/i, "")
    .replace(
      /\s*[-–—|,]?\s*(?:a\.?\s*s\.?|anno\s+scolastico)\s*[:\-–—]?\s*\d{2,4}\s*[/\-]\s*\d{2,4}.*$/i,
      ""
    )
    .replace(/\s*[-–—|:]\s*(?:elenco(?:\s+(?:alunni|studenti))?|alunni|studenti)\s*$/i, "")
    .trim();

  if (matchesStandaloneClassPattern(stripped)) {
    const norm = normalizeParsedClassCandidate(stripped);
    return norm.length >= 2 && norm.length <= 36 ? norm : null;
  }

  return null;
}

/**
 * Extracts an inline class token from a non-delimited student line such as:
 * - "3A Bianchi Luca luca@scuola.it"
 * - "Bianchi Luca (3A) luca@scuola.it"
 * - "Bianchi Luca - 3A - luca@scuola.it"
 * - "Bianchi Luca   3A INF   luca@scuola.it"
 */
function extractInlineClassFromStudentLine(
  line: string
): { rowClass: string; cleanedLine: string; removedEmails: number } | null {
  const emailRes = stripInlineEmailsFromText(line);
  const text = emailRes.text;
  if (!text) return null;

  // 1. Parenthesized class token: "Bianchi Luca (3A)" or "Bianchi Luca [2AIO]" or "Bianchi Luca [4B INF]"
  const parenMatch = text.match(/[\(\[]\s*(?:classe\s+|cl\.?\s*)?([1-5]\s*[°ªº^]?\s*[A-Z]{1,3}(?:\s+[A-Z]{2,12})?)\s*[\)\]]/i);
  if (parenMatch) {
    const rowClass = normalizeParsedClassCandidate(parenMatch[1]);
    const remainder = text.replace(parenMatch[0], " ").replace(/\s+/g, " ").trim();
    if (rowClass.length >= 2 && remainder.length >= 2) {
      return { rowClass, cleanedLine: remainder, removedEmails: emailRes.removedCount };
    }
  }

  // 2. Leading class token separated by space/dash: "3A Bianchi Luca" or "2AIO - Bianchi Luca" or "Classe 3A - Bianchi Luca"
  const leadMatch = text.match(
    /^(?:\d{1,3}\s*[.):]\s*)?(?:classe\s+|cl\.?\s*)?([1-5]\s*[°ªº^]?\s*[A-Z]{1,3})(?:\s*[-–—:|]\s*|\s+)([A-Za-zÀ-ÿ'][A-Za-zÀ-ÿ'.\- ]{2,})$/
  );
  if (leadMatch) {
    const rowClass = normalizeParsedClassCandidate(leadMatch[1]);
    const remainder = leadMatch[2].trim();
    if (rowClass.length >= 2 && remainder.length >= 3 && /[A-Za-zÀ-ÿ]{2,}/.test(remainder)) {
      return { rowClass, cleanedLine: remainder, removedEmails: emailRes.removedCount };
    }
  }

  // 3. Trailing class token separated by dash or spaces: "Bianchi Luca - 3A" or "Bianchi Luca   2AIO"
  const trailMatch = text.match(
    /^([A-Za-zÀ-ÿ'][A-Za-zÀ-ÿ'.\- ]{2,}?)(?:\s*[-–—:|]\s*|\s+)(?:classe\s+|cl\.?\s*)?([1-5]\s*[°ªº^]?\s*[A-Z]{1,3})$/
  );
  if (trailMatch) {
    const rowClass = normalizeParsedClassCandidate(trailMatch[2]);
    const remainder = trailMatch[1].trim();
    if (rowClass.length >= 2 && remainder.length >= 3) {
      return { rowClass, cleanedLine: remainder, removedEmails: emailRes.removedCount };
    }
  }

  // 4. Multi-space column alignment (2+ spaces): e.g. "Bianchi Luca   3B INF   ..."
  if (/\s{2,}/.test(text)) {
    const parts = text.split(/\s{2,}/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const classIdx = parts.findIndex((p) => isPlausibleClassToken(p));
      if (classIdx >= 0) {
        const rowClass = normalizeParsedClassCandidate(parts[classIdx]);
        const remainder = parts.filter((_p, i) => i !== classIdx).join(" ").trim();
        if (rowClass.length >= 2 && remainder.length >= 2) {
          return { rowClass, cleanedLine: remainder, removedEmails: emailRes.removedCount };
        }
      }
    }
  }

  return null;
}

export interface ParsedClassRosterGroup {
  className: string;
  names: string[];
}

export interface MultiClassRosterParseResult {
  classes: ParsedClassRosterGroup[];
  unassignedNames: string[];
  strippedEmailsCount: number;
}

interface TableColumnLayout {
  classCol: number;
  surnameCol: number;
  nameCol: number;
  fullNameCol: number;
}

function isRosterHeaderCell(loweredCell: string): boolean {
  if (!loweredCell || loweredCell.includes("@") || loweredCell.length > 42) return false;
  if (ROSTER_HEADER_WORDS.has(loweredCell)) return true;
  if (/\b(?:cognome|nome|alunn[oi]|student[ei]|nominativ[oi]|classe|sezione|e-?mail|mail|posta|account|google|matricola|codice)\b/.test(loweredCell)) {
    return true;
  }
  return false;
}

function detectTableHeaderLayout(cells: string[]): TableColumnLayout | null {
  if (cells.length < 2) return null;
  const lowered = cells.map((c) => c.trim().toLowerCase());
  const nonEmpty = lowered.filter(Boolean);
  if (nonEmpty.length < 2) return null;
  const headerHits = nonEmpty.filter((c) => isRosterHeaderCell(c)).length;
  if (headerHits < Math.ceil(nonEmpty.length * 0.6)) return null;

  let classCol = -1;
  let surnameCol = -1;
  let nameCol = -1;
  let fullNameCol = -1;

  lowered.forEach((c, i) => {
    if (!c) return;
    if (c === "classe" || c === "sezione" || /^(?:classe|sezione)\b/.test(c) || c === "classe/sezione" || c === "classe / sezione") {
      classCol = i;
    } else if (
      c === "nominativo" ||
      c === "nominativi" ||
      c === "alunno" ||
      c === "alunni" ||
      c === "studente" ||
      c === "studenti" ||
      c.includes("cognome e nome") ||
      c.includes("nome e cognome") ||
      c.includes("nome completo")
    ) {
      fullNameCol = i;
    } else if (c === "cognome" || /^cognome\b/.test(c)) {
      surnameCol = i;
    } else if (c === "nome" || /^nome\b/.test(c)) {
      nameCol = i;
    }
  });

  return { classCol, surnameCol, nameCol, fullNameCol };
}

/**
 * Parses a pasted list or imported document (DOCX/DOC/CSV/TXT) that may contain either:
 * - multiple classes separated by class headings ("Classe 1A", "2B INF", ...),
 * - a multi-class table/CSV with a "Classe" column ("Classe;Cognome;Nome;Email"), or
 * - a single flat list of student names (with or without emails).
 * All email addresses are stripped 100% locally so Zero-PII guarantees hold.
 */
export function parseStudentRostersByClass(rawText: string): MultiClassRosterParseResult {
  const lines = String(rawText || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[ \f\v]+|[ \f\v]+$/g, ""))
    .filter((line) => line.trim().length > 0);

  const classMap = new Map<string, { className: string; names: string[]; seen: Set<string> }>();
  const unassignedNames: string[] = [];
  const unassignedSeen = new Set<string>();
  let currentClass: string | null = null;
  let activeTableLayout: TableColumnLayout | null = null;
  let strippedEmailsCount = 0;

  const pushName = (targetClass: string | null, rawName: string) => {
    const cleaned = cleanStudentNameToken(rawName);
    strippedEmailsCount += cleaned.removedEmails;
    if (!cleaned.name) return;
    const key = cleaned.name.toLowerCase();

    if (targetClass) {
      const normClass = normalizeClassLabel(targetClass);
      if (!normClass) return;
      let group = classMap.get(normClass);
      if (!group) {
        group = { className: normClass, names: [], seen: new Set<string>() };
        classMap.set(normClass, group);
      }
      if (!group.seen.has(key)) {
        group.seen.add(key);
        group.names.push(cleaned.name);
      }
    } else if (!unassignedSeen.has(key)) {
      unassignedSeen.add(key);
      unassignedNames.push(cleaned.name);
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const trimmedLine = line.trim();
    if (SCHOOL_YEAR_ONLY_REGEX.test(trimmedLine) || SECTION_DIVIDER_REGEX.test(trimmedLine)) continue;

    // 1. Check if line is a class section heading (e.g. "Classe 3B", "1AO_RELIGIONE (9)", "2AIO_IRC (10)", "Classe\t3B")
    const headingClass = extractClassLabelFromHeadingLine(trimmedLine);
    if (headingClass) {
      currentClass = headingClass;
      activeTableLayout = null;
      continue;
    }

    const delim = detectDelimiter(line);
    if (delim) {
      const rawCells = line.split(delim).map(stripCsvQuotes);
      const nonEmptyCells = rawCells.filter(Boolean);
      if (nonEmptyCells.length === 0) continue;

      // 2. Check if this is a table header row (e.g. "Classe;Cognome;Nome;Email")
      const headerLayout = detectTableHeaderLayout(rawCells);
      if (headerLayout) {
        activeTableLayout = headerLayout;
        continue;
      }

      // Skip rows where every cell is a known header word
      if (nonEmptyCells.every((c) => ROSTER_HEADER_WORDS.has(c.toLowerCase()))) {
        continue;
      }

      // 3. Use detected header layout if available
      if (activeTableLayout) {
        let rowClass = currentClass;
        if (activeTableLayout.classCol >= 0 && rawCells[activeTableLayout.classCol]) {
          const candidate = normalizeParsedClassCandidate(rawCells[activeTableLayout.classCol]);
          if (candidate && candidate.length >= 2) {
            rowClass = candidate;
            // Carry forward for vertically-merged Word/Excel class columns
            currentClass = candidate;
          }
        }
        for (const c of rawCells) {
          if (c.includes("@")) strippedEmailsCount += 1;
        }
        let extractedName = "";
        if (activeTableLayout.surnameCol >= 0 || activeTableLayout.nameCol >= 0) {
          const parts: string[] = [];
          if (activeTableLayout.surnameCol >= 0 && rawCells[activeTableLayout.surnameCol]) {
            parts.push(rawCells[activeTableLayout.surnameCol]);
          }
          if (activeTableLayout.nameCol >= 0 && rawCells[activeTableLayout.nameCol]) {
            parts.push(rawCells[activeTableLayout.nameCol]);
          }
          extractedName = parts.join(" ").trim();
        } else if (activeTableLayout.fullNameCol >= 0 && rawCells[activeTableLayout.fullNameCol]) {
          extractedName = rawCells[activeTableLayout.fullNameCol];
        } else {
          // Fallback: non-class, non-email, non-index cells
          const fallbackCols = rawCells
            .filter((c, colIdx) => {
              if (!c) return false;
              if (colIdx === activeTableLayout!.classCol) return false;
              if (c.includes("@")) return false;
              if (colIdx === 0 && /^\d{1,3}[.)]?$/.test(c)) return false;
              return true;
            });
          extractedName = fallbackCols.slice(0, 2).join(" ");
        }
        if (extractedName) {
          pushName(rowClass, extractedName);
        }
        continue;
      }

      // 4. Delimited row without a prior header row
      let cols = nonEmptyCells.slice();
      // Drop leading numeric row-index column (e.g. "1;Bianchi;Luca")
      if (cols.length >= 2 && /^\d{1,3}[.)]?$/.test(cols[0])) {
        cols = cols.slice(1);
      }
      // Count & drop email columns
      const nonEmailCols: string[] = [];
      for (const c of cols) {
        if (c.includes("@")) {
          strippedEmailsCount += 1;
        } else {
          nonEmailCols.push(c);
        }
      }
      cols = nonEmailCols;
      if (cols.length === 0) continue;

      // Detect an embedded class column when no active section heading exists (or row explicitly carries class)
      let rowClass = currentClass;
      if (cols.length >= 2) {
        const classIdx = cols.findIndex((c) => isPlausibleClassToken(c));
        if (classIdx >= 0 && cols.length - 1 >= 1) {
          rowClass = normalizeParsedClassCandidate(cols[classIdx]);
          currentClass = rowClass;
          cols = cols.filter((_c, i) => i !== classIdx);
        }
      }

      const candidateName =
        delim === ","
          ? cols.length >= 2 && cols[0].length <= 40 && cols[1].length <= 40
            ? `${cols[0]} ${cols[1]}`
            : cols[0]
          : cols.slice(0, 2).join(" ");

      pushName(rowClass, candidateName);
    } else {
      // Plain text line: check for inline class token ("3A Bianchi Luca luca@scuola.it", "Bianchi Luca (3A)")
      const inlineClass = extractInlineClassFromStudentLine(line);
      if (inlineClass) {
        strippedEmailsCount += inlineClass.removedEmails;
        pushName(inlineClass.rowClass, inlineClass.cleanedLine);
      } else {
        pushName(currentClass, line);
      }
    }
  }

  const classes: ParsedClassRosterGroup[] = Array.from(classMap.values())
    .filter((g) => g.names.length > 0)
    .map((g) => ({ className: g.className, names: g.names }));

  return {
    classes,
    unassignedNames,
    strippedEmailsCount,
  };
}

export function parseStudentNamesList(rawText: string): string[] {
  const lines = String(rawText || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const parsed: string[] = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (SCHOOL_YEAR_ONLY_REGEX.test(line) || SECTION_DIVIDER_REGEX.test(line)) continue;
    let clean = line;

    // Handle CSV / tab / pipe pasted rows from electronic register (e.g. "1;Bianchi;Luca;luca@scuola.it")
    const delim = detectDelimiter(clean);

    if (delim) {
      let cols = clean
        .split(delim)
        .map(stripCsvQuotes)
        .filter(Boolean);

      // Drop leading numeric row-index column (e.g. "1;Bianchi;Luca")
      if (cols.length >= 2 && /^\d{1,3}[.)]?$/.test(cols[0])) {
        cols = cols.slice(1);
      }
      // Drop email columns so "Bianchi Luca;luca@scuola.it" keeps only the name
      cols = cols.filter((c) => !c.includes("@"));
      if (cols.length === 0) continue;

      // Skip common CSV header rows anywhere (e.g. "Cognome;Nome;Email" or repeated "N.;Alunno;Classe")
      if (cols.every((c) => ROSTER_HEADER_WORDS.has(c.toLowerCase()))) {
        continue;
      }

      if (delim === ",") {
        clean =
          cols.length >= 2 && cols[0].length <= 40 && cols[1].length <= 40
            ? `${cols[0]} ${cols[1]}`
            : cols[0];
      } else {
        clean = cols.slice(0, 2).join(" ");
      }
    } else {
      clean = stripCsvQuotes(clean);
      // Skip standalone single-column header rows (e.g. "Nominativo", "Alunno")
      if (ROSTER_HEADER_WORDS.has(clean.toLowerCase())) {
        continue;
      }
    }

    const cleanedToken = cleanStudentNameToken(clean);
    if (cleanedToken.name) {
      parsed.push(cleanedToken.name);
    }
  }
  return parsed;
}

function buildClassCodePrefix(className: string): string {
  const norm = normalizeClassLabel(className) || "CL";
  const compact = norm
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return compact || "CL";
}

export function generateClassRoster(
  rawClassName: string,
  rawNames: string[],
  existingRoster?: ZeroPiiClassRoster | null,
  schoolYear = getDefaultSchoolYear()
): ZeroPiiClassRoster {
  const className = normalizeClassLabel(rawClassName) || "3B";
  const prefix = buildClassCodePrefix(className);
  const nowIso = new Date().toISOString();

  const existingEntries = Array.isArray(existingRoster?.entries) ? existingRoster!.entries : [];
  const usedCodes = new Set<string>(existingEntries.map((e) => normalizeZeroPiiCode(e.code)));
  const existingByName = new Map<string, ZeroPiiStudentEntry>();
  for (const e of existingEntries) {
    existingByName.set(e.fullName.trim().toLowerCase(), e);
  }

  let nextIdx = 1;
  const allocateNextCode = (): string => {
    while (nextIdx < 999) {
      const candidate = `${prefix}-${String(nextIdx).padStart(2, "0")}`;
      nextIdx += 1;
      if (!usedCodes.has(candidate)) {
        usedCodes.add(candidate);
        return candidate;
      }
    }
    return `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  };

  const entries: ZeroPiiStudentEntry[] = [];
  const seenNames = new Set<string>();
  for (const name of rawNames) {
    const cleanName = String(name || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (cleanName.length < 2) continue;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const prev = existingByName.get(key);
    if (prev) {
      entries.push({ ...prev, fullName: cleanName });
    } else {
      entries.push({
        code: allocateNextCode(),
        fullName: cleanName,
      });
    }
  }

  const randomSuffix = Math.random().toString(36).slice(2, 6);
  return {
    id: existingRoster?.id || `roster_${prefix.toLowerCase()}_${Date.now().toString(36)}_${randomSuffix}`,
    className,
    schoolYear: existingRoster?.schoolYear || schoolYear,
    createdAt: existingRoster?.createdAt || nowIso,
    updatedAt: nowIso,
    entries,
  };
}

/**
 * Returns a new array of class rosters ordered naturally by Italian scholastic class label
 * (e.g. 1AO, 1BO, 2A, 2AIO, 5IA).
 */
export function sortZeroPiiRostersByClass(rosters: ZeroPiiClassRoster[]): ZeroPiiClassRoster[] {
  return (rosters || [])
    .slice()
    .sort((a, b) =>
      String(a.className || "").localeCompare(String(b.className || ""), "it", { numeric: true })
    );
}

/**
 * Non-destructively appends one or more new students to an existing Zero-PII class roster,
 * preserving all existing codes and skipping names already present (case-insensitive).
 */
export function appendStudentsToClassRoster(
  existingRoster: ZeroPiiClassRoster,
  newNames: string[],
  schoolYear?: string
): { roster: ZeroPiiClassRoster; addedCount: number } {
  const existingNames = (existingRoster.entries || []).map((e) => e.fullName);
  const existingSet = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const cleanedIncoming: string[] = [];
  for (const raw of newNames || []) {
    const clean = String(raw || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (existingSet.has(key)) continue;
    existingSet.add(key);
    cleanedIncoming.push(clean);
  }
  if (cleanedIncoming.length === 0) {
    return { roster: existingRoster, addedCount: 0 };
  }
  const merged = generateClassRoster(
    existingRoster.className,
    [...existingNames, ...cleanedIncoming],
    existingRoster,
    schoolYear || existingRoster.schoolYear
  );
  return { roster: merged, addedCount: cleanedIncoming.length };
}

export function buildZeroPiiLookupMap(rosters: ZeroPiiClassRoster[]): Map<string, ZeroPiiResolvedEntry> {
  const map = new Map<string, ZeroPiiResolvedEntry>();
  for (const roster of rosters || []) {
    for (const entry of roster.entries || []) {
      const code = normalizeZeroPiiCode(entry.code);
      if (!code || !entry.fullName) continue;
      map.set(code, {
        code,
        fullName: entry.fullName.trim(),
        className: roster.className,
        note: entry.note,
      });
    }
  }
  return map;
}

export function resolveZeroPiiDisplayName(
  entity: {
    Zero_PII?: boolean;
    Pseudo_Id?: string | null;
    Email?: string | null;
    studentEmail?: string | null;
    Nome?: string | null;
    studentName?: string | null;
  } | null | undefined,
  lookupMap: Map<string, ZeroPiiResolvedEntry>
): {
  displayName: string;
  isZeroPii: boolean;
  isDecoded: boolean;
  code: string | null;
  className?: string;
  note?: string;
} {
  const fallbackName = String(entity?.Nome || entity?.studentName || "Studente");
  const code = extractZeroPiiCodeFromEntity(entity);
  if (!code) {
    return { displayName: fallbackName, isZeroPii: false, isDecoded: false, code: null };
  }
  const hit = lookupMap.get(code);
  if (hit) {
    return {
      displayName: hit.fullName,
      isZeroPii: true,
      isDecoded: true,
      code,
      className: hit.className,
      note: hit.note,
    };
  }
  return {
    displayName: `Studente ${code}`,
    isZeroPii: true,
    isDecoded: false,
    code,
  };
}

// --- Web Crypto AES-256-GCM Encrypted Local Vault (Zero Server Involvement) ---

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveVaultKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("Web Crypto API non disponibile in questo browser.");
  }
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptZeroPiiVault(
  rosters: ZeroPiiClassRoster[],
  passphrase: string
): Promise<string> {
  const cleanPass = String(passphrase || "");
  if (cleanPass.length < 6) {
    throw new Error("Inserisci una password locale di almeno 6 caratteri per cifrare il file chiave.");
  }
  const payload: ZeroPiiVaultPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    rosters,
  };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(cleanPass, salt, ZERO_PII_PBKDF2_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    plaintext
  );
  const studentsCount = rosters.reduce((acc, r) => acc + (r.entries?.length || 0), 0);
  const envelope: EncryptedZeroPiiVaultFile = {
    format: ZERO_PII_VAULT_FORMAT,
    kdf: "PBKDF2-SHA256",
    iterations: ZERO_PII_PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    exportedAt: payload.exportedAt,
    classesCount: rosters.length,
    studentsCount,
  };
  return JSON.stringify(envelope, null, 2);
}

const MAX_ZERO_PII_VAULT_BYTES = 5 * 1024 * 1024;
const MAX_ZERO_PII_ROSTERS = 120;
const MAX_ZERO_PII_STUDENTS_PER_ROSTER = 200;

function sanitizeZeroPiiRosters(rawRosters: unknown): ZeroPiiClassRoster[] {
  if (!Array.isArray(rawRosters)) return [];
  const nowIso = new Date().toISOString();
  const out: ZeroPiiClassRoster[] = [];

  for (const item of rawRosters.slice(0, MAX_ZERO_PII_ROSTERS)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const className = normalizeClassLabel(String(rec.className || "").trim().slice(0, 40));
    if (!className) continue;

    const rawEntries = Array.isArray(rec.entries) ? rec.entries : [];
    const entries: ZeroPiiStudentEntry[] = [];
    const seenCodes = new Set<string>();
    for (const rawEntry of rawEntries.slice(0, MAX_ZERO_PII_STUDENTS_PER_ROSTER)) {
      if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) continue;
      const e = rawEntry as Record<string, unknown>;
      const code = normalizeZeroPiiCode(String(e.code || ""));
      const fullName = String(e.fullName || "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!isValidZeroPiiCode(code) || fullName.length < 2 || seenCodes.has(code)) continue;
      seenCodes.add(code);
      const note = typeof e.note === "string" && e.note.trim() ? e.note.trim().slice(0, 200) : undefined;
      entries.push(note ? { code, fullName, note } : { code, fullName });
    }

    const rawId = String(rec.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
    out.push({
      id: rawId || `roster_${buildClassCodePrefix(className).toLowerCase()}_${out.length + 1}`,
      className,
      schoolYear: String(rec.schoolYear || getDefaultSchoolYear()).trim().slice(0, 20) || getDefaultSchoolYear(),
      createdAt: String(rec.createdAt || nowIso).trim().slice(0, 64) || nowIso,
      updatedAt: String(rec.updatedAt || nowIso).trim().slice(0, 64) || nowIso,
      entries,
    });
  }

  return out;
}

export async function decryptZeroPiiVault(
  fileContent: string,
  passphrase: string
): Promise<ZeroPiiVaultPayload> {
  const rawContent = String(fileContent || "");
  if (!rawContent || rawContent.length > MAX_ZERO_PII_VAULT_BYTES) {
    throw new Error("Il file selezionato supera la dimensione consentita o è vuoto.");
  }
  let parsed: any;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    throw new Error("Il file selezionato non è un file chiave di pseudonimizzazione valido (.zeropii.json).");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    parsed.format !== ZERO_PII_VAULT_FORMAT ||
    typeof parsed.salt !== "string" ||
    typeof parsed.iv !== "string" ||
    typeof parsed.ciphertext !== "string"
  ) {
    throw new Error("Formato file chiave di pseudonimizzazione non riconosciuto.");
  }
  const iterations =
    typeof parsed.iterations === "number" &&
    Number.isInteger(parsed.iterations) &&
    parsed.iterations >= 50_000 &&
    parsed.iterations <= 1_000_000
      ? parsed.iterations
      : ZERO_PII_PBKDF2_ITERATIONS;
  try {
    const salt = base64ToBytes(parsed.salt);
    const iv = base64ToBytes(parsed.iv);
    const ciphertext = base64ToBytes(parsed.ciphertext);
    if (salt.length < 16 || salt.length > 64 || iv.length !== 12 || ciphertext.length < 16) {
      throw new Error("Formato file chiave di pseudonimizzazione non riconosciuto.");
    }
    const key = await deriveVaultKey(String(passphrase || ""), salt, iterations);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuf));
    if (!decoded || typeof decoded !== "object" || decoded.version !== 1 || !Array.isArray(decoded.rosters)) {
      throw new Error("Contenuto del file chiave corrotto.");
    }
    return {
      version: 1,
      exportedAt: String(decoded.exportedAt || new Date().toISOString()).slice(0, 64),
      rosters: sanitizeZeroPiiRosters(decoded.rosters),
    };
  } catch (err: any) {
    if (err?.message && (err.message.includes("Contenuto") || err.message.includes("Formato"))) throw err;
    throw new Error("Password errata oppure file chiave di pseudonimizzazione danneggiato.");
  }
}

// Session-only browser cache (never persisted to cloud, wiped on tab close or sign-out)
export function saveZeroPiiSessionCache(rosters: ZeroPiiClassRoster[]): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (!rosters || rosters.length === 0) {
      sessionStorage.removeItem(ZERO_PII_SESSION_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(ZERO_PII_SESSION_STORAGE_KEY, JSON.stringify(rosters));
  } catch {
    // Storage unavailable
  }
}

export function loadZeroPiiSessionCache(): ZeroPiiClassRoster[] {
  try {
    if (typeof sessionStorage === "undefined") return [];
    const raw = sessionStorage.getItem(ZERO_PII_SESSION_STORAGE_KEY);
    if (!raw || raw.length > MAX_ZERO_PII_VAULT_BYTES) return [];
    const parsed = JSON.parse(raw);
    return sanitizeZeroPiiRosters(parsed);
  } catch {
    return [];
  }
}

export function clearZeroPiiSessionCache(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(ZERO_PII_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderSlipCardsHtml(roster: ZeroPiiClassRoster): string {
  const safeClass = escapeHtml(roster.className);
  const safeYear = escapeHtml(roster.schoolYear || getDefaultSchoolYear());
  return (roster.entries || [])
    .map(
      (entry) => `
      <div class="slip">
        <div class="slip-header">
          <span class="badge">MODALITÀ PSEUDONIMIZZAZIONE · ${safeClass}</span>
          <span class="year">A.S. ${safeYear}</span>
        </div>
        <div class="student-name">${escapeHtml(entry.fullName)}</div>
        <div class="code-box">
          <div class="code-label">IL TUO CODICE ANONIMO PERSONALE</div>
          <div class="code-value">${escapeHtml(entry.code)}</div>
        </div>
        <div class="instructions">
          In verifica scegli <b>"Pseudonimizzazione"</b>, inserisci questo codice e il <b>PIN</b> proiettato alla LIM. Non inserire nome o email. Conserva questo talloncino per l'anno scolastico.
        </div>
      </div>`
    )
    .join("\n");
}

const PRINTABLE_SLIPS_BASE_CSS = `
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #f8fafc;
      margin: 0;
      padding: 16px;
    }
    .toolbar {
      max-width: 900px;
      margin: 0 auto 16px auto;
      padding: 12px 16px;
      background: #0f172a;
      color: #f8fafc;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .toolbar button {
      background: #10b981;
      color: #022c22;
      border: none;
      padding: 8px 16px;
      border-radius: 8px;
      font-weight: 700;
      cursor: pointer;
    }
    .class-nav {
      max-width: 900px;
      margin: 0 auto 16px auto;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .class-nav a {
      font-size: 11px;
      font-weight: 700;
      color: #0f766e;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 4px 8px;
      text-decoration: none;
    }
    .class-section {
      max-width: 900px;
      margin: 0 auto 24px auto;
    }
    .class-section.page-break {
      break-before: page;
      page-break-before: always;
    }
    .class-banner {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 5px;
      margin-bottom: 10px;
      break-after: avoid;
      page-break-after: avoid;
    }
    .class-banner h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 800;
      letter-spacing: 0.02em;
      color: #0f172a;
    }
    .class-banner span {
      font-size: 11px;
      font-weight: 600;
      color: #475569;
    }
    .grid {
      max-width: 900px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }
    .slip {
      background: #ffffff;
      border: 1.5px dashed #64748b;
      border-radius: 10px;
      padding: 12px 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .slip-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .badge {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.05em;
      color: #0f766e;
      background: #ccfbf1;
      padding: 2px 7px;
      border-radius: 5px;
    }
    .year {
      font-size: 10px;
      color: #64748b;
      font-weight: 600;
    }
    .student-name {
      font-size: 15px;
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 8px;
    }
    .code-box {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 8px 10px;
      text-align: center;
      margin-bottom: 8px;
    }
    .code-label {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #475569;
    }
    .code-value {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 22px;
      font-weight: 900;
      letter-spacing: 0.08em;
      color: #0f172a;
      margin-top: 2px;
    }
    .instructions {
      font-size: 10px;
      line-height: 1.4;
      color: #334155;
    }
    @media print {
      body {
        background: #ffffff;
        padding: 0;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .toolbar, .class-nav { display: none; }
      .class-section { max-width: none; margin: 0; }
      .grid { max-width: none; }
    }`;

/**
 * Builds a standalone A4 printable HTML document with cut-out student code slips
 * (Domain 1: stays 100% local on the teacher's computer; safe in iframes without window.open).
 */
export function buildPrintableCodeSlipsHtml(roster: ZeroPiiClassRoster): string {
  const safeClass = escapeHtml(roster.className);
  const cardsHtml = renderSlipCardsHtml(roster);

  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>Talloncini Codici Pseudonimizzazione — Classe ${safeClass}</title>
  <style>${PRINTABLE_SLIPS_BASE_CSS}
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>Talloncini Pseudonimizzazione — Classe ${safeClass} (${roster.entries.length} alunni)</strong><br />
      <small>Documento riservato al docente (Dominio 1 locale · non caricare sul cloud)</small>
    </div>
    <button onclick="window.print()">Stampa Foglio A4</button>
  </div>
  <div class="grid">
    ${cardsHtml}
  </div>
</body>
</html>`;
}

/**
 * Builds a single A4 printable HTML document containing cut-out code slips for ALL
 * loaded classes together, sorted naturally by class name with an automatic page break
 * before each class so printed sheets never mix students from different classes.
 */
export function buildPrintableCodeSlipsForAllClassesHtml(rosters: ZeroPiiClassRoster[]): string {
  const nonEmpty = (rosters || [])
    .filter((r) => Array.isArray(r.entries) && r.entries.length > 0)
    .slice()
    .sort((a, b) => a.className.localeCompare(b.className, "it", { numeric: true }));

  if (nonEmpty.length === 1) {
    return buildPrintableCodeSlipsHtml(nonEmpty[0]);
  }

  const totalStudents = nonEmpty.reduce((acc, r) => acc + r.entries.length, 0);

  const navHtml = nonEmpty
    .map(
      (r, idx) =>
        `<a href="#classe-${idx}">${escapeHtml(r.className)} (${r.entries.length})</a>`
    )
    .join("\n    ");

  const sectionsHtml = nonEmpty
    .map((roster, idx) => {
      const safeClass = escapeHtml(roster.className);
      const safeYear = escapeHtml(roster.schoolYear || getDefaultSchoolYear());
      const cardsHtml = renderSlipCardsHtml(roster);
      const breakClass = idx > 0 ? " page-break" : "";
      return `
  <section id="classe-${idx}" class="class-section${breakClass}">
    <div class="class-banner">
      <h2>Classe ${safeClass} · ${roster.entries.length} ${roster.entries.length === 1 ? "alunno" : "alunni"}</h2>
      <span>A.S. ${safeYear} · Pagina separata per classe</span>
    </div>
    <div class="grid">
      ${cardsHtml}
    </div>
  </section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>Talloncini Codici Pseudonimizzazione — Tutte le Classi (${nonEmpty.length})</title>
  <style>${PRINTABLE_SLIPS_BASE_CSS}
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>Talloncini Pseudonimizzazione — ${nonEmpty.length} classi (${totalStudents} alunni)</strong><br />
      <small>Ogni classe inizia su un nuovo foglio A4 · Documento riservato al docente (Dominio 1 locale)</small>
    </div>
    <button onclick="window.print()">Stampa Tutti i Fogli A4</button>
  </div>
  ${navHtml ? `<nav class="class-nav" aria-label="Indice classi">\n    ${navHtml}\n  </nav>` : ""}
  ${sectionsHtml}
</body>
</html>`;
}

export interface ZeroPiiRollCallSummary {
  targetClasses: string[];
  expectedTotal: number;
  presentCount: number;
  missingEntries: ZeroPiiResolvedEntry[];
}

/**
 * Computes a 100% client-side attendance roll call for a Zero-PII session by
 * comparing expected roster codes (Domain 1) against connected/submitted
 * students seen in the live monitor. Never sends names to any server.
 */
export function computeZeroPiiRollCall(
  lookupMap: Map<string, ZeroPiiResolvedEntry> | undefined | null,
  presentEntities: Array<{
    Email?: string;
    studentEmail?: string;
    Pseudo_Id?: string;
    Nome?: string;
    studentName?: string;
    Classe?: string;
    studentClass?: string;
  }>,
  options?: {
    allowedClasses?: string[];
    targetClass?: string;
    activeClassFilter?: string;
  }
): ZeroPiiRollCallSummary | null {
  if (!lookupMap || lookupMap.size === 0) return null;

  const presentCodes = new Set<string>();
  const inferredClasses = new Set<string>();
  for (const entity of presentEntities) {
    const code = extractZeroPiiCodeFromEntity(entity);
    if (code) {
      presentCodes.add(code);
      const matched = lookupMap.get(code);
      if (matched?.className) {
        inferredClasses.add(normalizeClassLabel(matched.className));
      }
    }
    const cls = normalizeClassLabel(entity.studentClass || entity.Classe || "");
    if (cls) inferredClasses.add(cls);
  }

  const targetClassSet = new Set<string>();
  const activeFilter = normalizeClassLabel(options?.activeClassFilter || "");
  if (activeFilter && activeFilter !== "ALL") {
    targetClassSet.add(activeFilter);
  } else {
    for (const raw of options?.allowedClasses || []) {
      const norm = normalizeClassLabel(raw);
      if (norm) targetClassSet.add(norm);
    }
    const singleTarget = normalizeClassLabel(options?.targetClass || "");
    if (singleTarget) targetClassSet.add(singleTarget);
    if (targetClassSet.size === 0) {
      for (const cls of inferredClasses) {
        if (cls) targetClassSet.add(cls);
      }
    }
    if (targetClassSet.size === 0) {
      const allLoadedClasses = new Set<string>();
      for (const entry of lookupMap.values()) {
        const norm = normalizeClassLabel(entry.className);
        if (norm) allLoadedClasses.add(norm);
      }
      if (allLoadedClasses.size === 1) {
        for (const cls of allLoadedClasses) targetClassSet.add(cls);
      }
    }
  }

  if (targetClassSet.size === 0) return null;

  const expectedEntries: ZeroPiiResolvedEntry[] = [];
  for (const entry of lookupMap.values()) {
    const normClass = normalizeClassLabel(entry.className);
    if (targetClassSet.has(normClass)) {
      expectedEntries.push(entry);
    }
  }
  if (expectedEntries.length === 0) return null;

  expectedEntries.sort((a, b) => {
    const clsCmp = a.className.localeCompare(b.className, "it", { numeric: true });
    if (clsCmp !== 0) return clsCmp;
    return a.code.localeCompare(b.code, "it", { numeric: true });
  });

  const missingEntries = expectedEntries.filter((e) => !presentCodes.has(normalizeZeroPiiCode(e.code)));
  const presentCount = expectedEntries.length - missingEntries.length;

  return {
    targetClasses: Array.from(targetClassSet).sort((a, b) => a.localeCompare(b, "it", { numeric: true })),
    expectedTotal: expectedEntries.length,
    presentCount,
    missingEntries,
  };
}

