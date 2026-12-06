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
  "classe",
  "email",
  "e-mail",
  "mail",
  "n",
  "n.",
  "nr",
  "id",
]);

function stripCsvQuotes(cell: string): string {
  const t = cell.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1).replace(/""/g, '"').trim();
  }
  return t;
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
    let clean = line;

    // Handle CSV / tab pasted rows from electronic register (e.g. "1;Bianchi;Luca;luca@scuola.it")
    const delim = clean.includes("\t")
      ? "\t"
      : clean.includes(";")
      ? ";"
      : clean.includes(",")
      ? ","
      : null;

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

    // Strip optional leading numbering (e.g. "1. ", "02) ", "3 - ", "- ")
    clean = clean.replace(/^(?:\d{1,3}\s*[.):\-–]\s*|[-•*]\s+)/, "").trim();
    clean = clean.replace(/\s+/g, " ").trim().slice(0, 120);
    if (clean.length >= 2) {
      parsed.push(clean);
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

  return {
    id: existingRoster?.id || `roster_${prefix.toLowerCase()}_${Date.now().toString(36)}`,
    className,
    schoolYear: existingRoster?.schoolYear || schoolYear,
    createdAt: existingRoster?.createdAt || nowIso,
    updatedAt: nowIso,
    entries,
  };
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

export async function decryptZeroPiiVault(
  fileContent: string,
  passphrase: string
): Promise<ZeroPiiVaultPayload> {
  let parsed: any;
  try {
    parsed = JSON.parse(String(fileContent || ""));
  } catch {
    throw new Error("Il file selezionato non è un file chiave Zero-PII valido (.zeropii.json).");
  }
  if (
    !parsed ||
    parsed.format !== ZERO_PII_VAULT_FORMAT ||
    typeof parsed.salt !== "string" ||
    typeof parsed.iv !== "string" ||
    typeof parsed.ciphertext !== "string"
  ) {
    throw new Error("Formato file chiave Zero-PII non riconosciuto.");
  }
  const iterations =
    typeof parsed.iterations === "number" && parsed.iterations >= 50_000 && parsed.iterations <= 1_000_000
      ? parsed.iterations
      : ZERO_PII_PBKDF2_ITERATIONS;
  try {
    const salt = base64ToBytes(parsed.salt);
    const iv = base64ToBytes(parsed.iv);
    const ciphertext = base64ToBytes(parsed.ciphertext);
    const key = await deriveVaultKey(String(passphrase || ""), salt, iterations);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuf));
    if (!decoded || decoded.version !== 1 || !Array.isArray(decoded.rosters)) {
      throw new Error("Contenuto del file chiave corrotto.");
    }
    return decoded as ZeroPiiVaultPayload;
  } catch (err: any) {
    if (err?.message && err.message.includes("Contenuto")) throw err;
    throw new Error("Password errata oppure file chiave Zero-PII danneggiato.");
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
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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

/**
 * Builds a standalone A4 printable HTML document with cut-out student code slips
 * (Domain 1: stays 100% local on the teacher's computer; safe in iframes without window.open).
 */
export function buildPrintableCodeSlipsHtml(roster: ZeroPiiClassRoster): string {
  const safeClass = escapeHtml(roster.className);
  const safeYear = escapeHtml(roster.schoolYear || getDefaultSchoolYear());
  const cardsHtml = (roster.entries || [])
    .map(
      (entry) => `
      <div class="slip">
        <div class="slip-header">
          <span class="badge">MODALITÀ ZERO-PII · ${safeClass}</span>
          <span class="year">A.S. ${safeYear}</span>
        </div>
        <div class="student-name">${escapeHtml(entry.fullName)}</div>
        <div class="code-box">
          <div class="code-label">IL TUO CODICE ANONIMO PERSONALE</div>
          <div class="code-value">${escapeHtml(entry.code)}</div>
        </div>
        <div class="instructions">
          In verifica scegli <b>"Codice Anonimo (Zero-PII)"</b>, inserisci questo codice e il <b>PIN</b> proiettato alla LIM. Non inserire nome o email. Conserva questo talloncino per l'anno scolastico.
        </div>
      </div>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>Talloncini Codici Zero-PII — Classe ${safeClass}</title>
  <style>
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
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none; }
      .grid { max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>Talloncini Zero-PII — Classe ${safeClass} (${roster.entries.length} alunni)</strong><br />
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

