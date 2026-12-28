import { safeCodePoint } from "./markdownSanitizer";

/**
 * Import of questions from the public link of a Google Form.
 *
 * Google publishes the whole form skeleton inside the responder page as
 * `var FB_PUBLIC_LOAD_DATA_ = [...]`. We read that array server-side (the
 * browser cannot, because of CORS) and turn it into the app exam schema.
 *
 * Two limits are honest and structural:
 *  - the public page never contains the quiz answer key; the teacher marks the
 *    correct answers once in the review step, unless a key source is available:
 *    with FORMS_API_KEY the official Forms API fills them in, or a deployed
 *    Apps Script Web App can do the same even for private forms. Both paths
 *    pre-mark the review step instead of skipping it;
 *  - file-upload questions cannot be imported and are reported as skipped.
 */

import type { GoogleFormsImportResult } from "./googleFormsImport";
import { stripQuestionNumbering } from "./questionText";

export type LinkedQuestionKind = "mc" | "checkbox" | "open" | "scale" | "grid";

/** Where the correct-answer key came from, when one could be read automatically. */
export type LinkedFormKeySource = "api" | "script";

/** Which import route produced the payload (drives the hints in the modal). */
export type LinkedFormOrigin = "link" | "script" | "google";

export interface LinkedFormIntroBlock {
  title?: string;
  body?: string;
}

export type ExamChoiceType = "RADIO" | "CHECKBOX" | "DROP_DOWN";

export interface ExamChoiceDefinition {
  options: string[];
  type: ExamChoiceType;
  hasOther?: boolean;
}

export interface ExamGridDefinition {
  rows: string[];
  columns: string[];
  type?: "RADIO" | "CHECKBOX";
}

export interface ExamScaleDefinition {
  low: number;
  high: number;
  lowLabel?: string;
  highLabel?: string;
}

export type ExamInputType = "date" | "time" | "datetime";

export interface LinkedFormQuestion {
  /** Google entry id — stable, used as the review key. */
  id: string;
  kind: LinkedQuestionKind;
  question: string;
  /** Subtitle / instructions / context written under the question in Google Forms. */
  description?: string;
  options: string[];
  /** Native Google Forms choice control type (`RADIO`, `CHECKBOX`, `DROP_DOWN`). */
  choiceType?: ExamChoiceType;
  /** True when the Google Forms choice question includes an editable "Altro..." option. */
  hasOther?: boolean;
  required: boolean;
  section?: string;
  /** Unique section key so distinct Google Form page breaks never merge accidentally. */
  sectionId?: string;
  /** Description text written on the Google Form section header (`pageBreakItem`). */
  sectionDescription?: string;
  /** Standalone text/instruction blocks (`textItem`) placed immediately before this question. */
  introBlocks?: LinkedFormIntroBlock[];
  /** Original 1-based position in the Google Form so MC & open questions stay in exact order. */
  order?: number;
  /** Extra information shown under the question and used as grading criteria. */
  note?: string;
  /** Answer feedback / explanation read from Google Forms quiz grading when available. */
  explanation?: string;
  /** True for Google Forms single-line short answers (vs multi-line paragraph answers). */
  shortAnswer?: boolean;
  /** Native HTML input type for Google Forms date/time questions. */
  inputType?: ExamInputType;
  /** Structured metadata for Google Forms grid questions. */
  grid?: ExamGridDefinition;
  /** Structured metadata for Google Forms linear scale / rating questions. */
  scale?: ExamScaleDefinition;
  /** Correct option (0-based) read from the answer key, when available. */
  correctIndex?: number;
  /** Points of the question when the form is a Quiz; drives the exam weight. */
  points?: number;
  /** Figure of the question (data URL from the script/upload, or https URL). */
  image?: string;
}

const OTHER_ANSWER_PREFIX = "Altro: ";

export interface ParsedChoiceAnswer {
  selected: string[];
  otherSelected: boolean;
  otherText: string;
}

/**
 * Serializes radio / checkbox / dropdown selections (including optional "Altro: ...")
 * into clean human-readable text stored in `answers.oe[id]`.
 */
export function formatChoiceAnswerText(
  state: ParsedChoiceAnswer,
  type: ExamChoiceType
): string {
  const cleanSelected = state.selected.map((s) => s.trim()).filter(Boolean);
  const otherEntry = state.otherSelected
    ? state.otherText.trim()
      ? `${OTHER_ANSWER_PREFIX}${state.otherText.trim()}`
      : "Altro"
    : "";

  if (type === "CHECKBOX") {
    const lines = [...cleanSelected];
    if (otherEntry) lines.push(otherEntry);
    return lines.join("\n");
  }
  if (state.otherSelected) return otherEntry;
  return cleanSelected[0] || "";
}

/**
 * Parses serialized `answers.oe[id]` back into structured choice selection state.
 */
export function parseChoiceAnswerText(
  rawText: string,
  options: string[],
  type: ExamChoiceType,
  hasOther = false
): ParsedChoiceAnswer {
  const empty: ParsedChoiceAnswer = { selected: [], otherSelected: false, otherText: "" };
  if (!rawText || typeof rawText !== "string") return empty;
  const trimmed = rawText.trim();
  if (!trimmed) return empty;

  const optionByNorm = new Map<string, string>();
  options.forEach((opt) => optionByNorm.set(opt.trim().toLowerCase(), opt));

  if (type !== "CHECKBOX") {
    const matched = optionByNorm.get(trimmed.toLowerCase());
    if (matched !== undefined) {
      return { selected: [matched], otherSelected: false, otherText: "" };
    }
    if (hasOther) {
      if (trimmed.toLowerCase() === "altro") {
        return { selected: [], otherSelected: true, otherText: "" };
      }
      if (trimmed.toLowerCase().startsWith(OTHER_ANSWER_PREFIX.toLowerCase())) {
        return {
          selected: [],
          otherSelected: true,
          otherText: trimmed.slice(OTHER_ANSWER_PREFIX.length),
        };
      }
      return { selected: [], otherSelected: true, otherText: trimmed };
    }
    return empty;
  }

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const selected: string[] = [];
  const seen = new Set<string>();
  let otherSelected = false;
  let otherText = "";

  for (const line of lines) {
    const matched = optionByNorm.get(line.toLowerCase());
    if (matched !== undefined) {
      if (!seen.has(matched)) {
        seen.add(matched);
        selected.push(matched);
      }
      continue;
    }
    if (hasOther) {
      if (line.toLowerCase() === "altro") {
        otherSelected = true;
      } else if (line.toLowerCase().startsWith(OTHER_ANSWER_PREFIX.toLowerCase())) {
        otherSelected = true;
        otherText = line.slice(OTHER_ANSWER_PREFIX.length);
      } else {
        otherSelected = true;
        otherText = otherText ? `${otherText}, ${line}` : line;
      }
    }
  }

  return { selected, otherSelected, otherText };
}

/**
 * Serializes matrix grid selections (`rowIndex -> selected colIndex[]`) into
 * clean, human-readable lines for storage in `answers.oe[id]`, live monitor,
 * PDF report export, and grading.
 */
export function formatGridAnswerText(
  selections: Record<number, number[]>,
  rows: string[],
  columns: string[]
): string {
  const lines: string[] = [];
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const rawCols = Array.isArray(selections[rIdx]) ? selections[rIdx] : [];
    const validCols = Array.from(
      new Set(rawCols.filter((c) => Number.isInteger(c) && c >= 0 && c < columns.length))
    ).sort((a, b) => a - b);
    if (validCols.length === 0) continue;
    const labels = validCols.map((c) => columns[c]).join(" | ");
    lines.push(`${rIdx + 1}. ${rows[rIdx]} → ${labels}`);
  }
  return lines.join("\n");
}

/**
 * Parses serialized grid answer text back into `rowIndex -> selected colIndex[]`.
 */
export function parseGridAnswerText(
  rawText: string,
  rows: string[],
  columns: string[]
): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  if (!rawText || typeof rawText !== "string" || rows.length === 0 || columns.length === 0) {
    return out;
  }
  const colIndexByNorm = new Map<string, number>();
  columns.forEach((col, idx) => {
    colIndexByNorm.set(col.trim().toLowerCase(), idx);
  });

  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^(\d+)\.\s+(.+)$/.exec(line);
    if (!match) continue;
    const rowIdx = Number(match[1]) - 1;
    if (!Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx >= rows.length) continue;
    const rest = match[2];
    const sepIdx = rest.lastIndexOf(" → ");
    if (sepIdx < 0) continue;
    const valuePart = rest.slice(sepIdx + 3).trim();
    if (!valuePart) continue;

    const exactIdx = colIndexByNorm.get(valuePart.toLowerCase());
    if (exactIdx !== undefined) {
      out[rowIdx] = [exactIdx];
      continue;
    }
    const parts = valuePart.split(" | ").map((p) => p.trim().toLowerCase());
    const matchedCols = Array.from(
      new Set(
        parts
          .map((p) => colIndexByNorm.get(p))
          .filter((idx): idx is number => idx !== undefined)
      )
    ).sort((a, b) => a - b);
    if (matchedCols.length > 0) {
      out[rowIdx] = matchedCols;
    }
  }
  return out;
}

/** Hard cap for one image carried inside the payload (base64 characters). */
export const MAX_IMAGE_CHARS = 1_200_000;

/**
 * Only self-contained data URLs (script/upload) and plain https links are
 * accepted: anything else would not render for the student or would be a
 * vector for injecting markup.
 */
export function normalizeQuestionImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const src = value.trim();
  if (!src) return "";
  // Allow only safe raster data URLs (never SVG, which can embed scripts/event handlers).
  if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i.test(src)) {
    return src.length <= MAX_IMAGE_CHARS ? src : "";
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(src) && src.length <= 2048) {
    try {
      const parsed = new URL(src);
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
        return src;
      }
    } catch {
      return "";
    }
  }
  return "";
}

export interface LinkedFormPayload {
  title: string;
  description?: string;
  /** Dichiarata da google-forms-export.gs: assente = deployment vecchio. */
  scriptVersion?: string;
  questions: LinkedFormQuestion[];
  /** Items that could not be imported (file upload, images, ...). */
  skipped: string[];
  sourceUrl: string;
  /** Route that produced this payload (link pubblico, script, OAuth Google). */
  importedVia?: LinkedFormOrigin;
  /** Set when at least one correct answer was read automatically. */
  keySource?: LinkedFormKeySource;
  /** How many questions carry an automatically read correct answer. */
  keyedCount?: number;
}

const FORM_ID_RE = /^1FAIpQLS[A-Za-z0-9_-]{8,}$/;
const ALLOWED_FORM_HOSTS = ["docs.google.com", "forms.google.com", "forms.gle"];

const FORM_LINK_ERROR =
  "Incolla il link del modulo Google (docs.google.com/forms/... oppure forms.gle/...).";

/** True when the URL is a clean HTTPS link on a host Google serves forms from. */
export function isAllowedFormHost(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password || parsed.port) return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_FORM_HOSTS.includes(host);
  } catch {
    return false;
  }
}

/**
 * Turns whatever the teacher pasted (short link, viewform/edit link, bare id)
 * into the URL the server should fetch. Throws with a readable message.
 */
export function buildFormViewUrl(input: string): string {
  const raw = (input || "").trim();
  if (!raw) throw new Error(FORM_LINK_ERROR);

  if (FORM_ID_RE.test(raw)) {
    return `https://docs.google.com/forms/d/e/${raw}/viewform`;
  }

  if (raw.includes("..")) {
    throw new Error(FORM_LINK_ERROR);
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error(FORM_LINK_ERROR);
  }

  if (parsed.username || parsed.password || parsed.port) {
    throw new Error(FORM_LINK_ERROR);
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_FORM_HOSTS.includes(host)) throw new Error(FORM_LINK_ERROR);

  if (host === "forms.gle") {
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (!/^\/[A-Za-z0-9_-]{3,80}$/.test(cleanPath)) throw new Error(FORM_LINK_ERROR);
    return `https://forms.gle${cleanPath}`;
  }

  const path = parsed.pathname;
  const published = /^\/forms\/(?:u\/\d+\/)?d\/e\/([A-Za-z0-9_-]{10,})(?:\/|$)/.exec(path);
  if (published) {
    return `https://docs.google.com/forms/d/e/${published[1]}/viewform`;
  }
  const direct = /^\/forms\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,})(?:\/|$)/.exec(path);
  if (direct) {
    return `https://docs.google.com/forms/d/${direct[1]}/viewform`;
  }

  throw new Error(FORM_LINK_ERROR);
}

/** Extracts the form id from any docs.google.com/forms/... URL (published or direct, including /u/<n>/). */
export function extractFormIdFromUrl(url: string): string | null {
  const match = /\/forms\/(?:u\/\d+\/)?(?:d\/e\/|d\/)([A-Za-z0-9_-]{10,})(?:\/|$|\?|#)/.exec(url || "");
  return match ? match[1] : null;
}

/**
 * Extracts the editor Form ID required by the official Google Forms API
 * (`forms.googleapis.com/v1/forms/{formId}`). Distinguishes published responder
 * links (`/d/e/1FAIpQLS...`) so the UI can guide the teacher clearly.
 */
export function extractEditorFormIdFromUrl(
  input: string
): { ok: true; formId: string } | { ok: false; reason: "responder_link" | "short_link" | "invalid" } {
  const raw = (input || "").trim();
  if (!raw) return { ok: false, reason: "invalid" };

  if (FORM_ID_RE.test(raw)) {
    return { ok: false, reason: "responder_link" };
  }
  if (/^[A-Za-z0-9_-]{20,80}$/.test(raw)) {
    return { ok: true, formId: raw };
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { ok: false, reason: "invalid" };
  }

  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return { ok: false, reason: "invalid" };
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_FORM_HOSTS.includes(host)) {
    return { ok: false, reason: "invalid" };
  }
  if (host === "forms.gle") {
    return { ok: false, reason: "short_link" };
  }

  const path = parsed.pathname;
  if (/^\/forms\/(?:u\/\d+\/)?d\/e\/[A-Za-z0-9_-]{10,}(?:\/|$)/.test(path)) {
    return { ok: false, reason: "responder_link" };
  }
  const direct = /^\/forms\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,})(?:\/|$)/.exec(path);
  if (direct) {
    return { ok: true, formId: direct[1] };
  }
  return { ok: false, reason: "invalid" };
}

/** A deployed Apps Script Web App endpoint (exec or dev deployment). Accepts
 *  the "/u/<n>/" path segment Google adds when the URL is copied while logged in. */
const APPS_SCRIPT_EXEC_PATH_RE = /^\/macros\/(?:u\/\d+\/)?s\/[A-Za-z0-9_-]+\/(?:exec|dev)\/?$/;

/** Validates and cleans the Web App URL the teacher pasted; null when unusable. */
export function normalizeAppsScriptExecUrl(raw: string): string | null {
  const url = (raw || "").trim();
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname.toLowerCase() !== "script.google.com" ||
    parsed.port !== "" ||
    parsed.username !== "" ||
    parsed.password !== ""
  ) {
    return null;
  }
  if (!APPS_SCRIPT_EXEC_PATH_RE.test(parsed.pathname)) return null;
  // Canonical form (no /u/N/, no query): reachable by anyone, no account bias.
  const canonicalPath = parsed.pathname.replace(/\/u\/\d+\//, "/").replace(/\/$/, "");
  return `https://script.google.com${canonicalPath}`;
}

/** Normalized, punctuation-free matching key ("Qual è la capitale?" -> "qualelacapitale"). */
function matchKey(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Bracket-aware extraction of the FB_PUBLIC_LOAD_DATA_ array. */
function extractPublicLoadData(html: string): unknown[] | null {
  const marker = html.indexOf("FB_PUBLIC_LOAD_DATA_");
  if (marker === -1) return null;
  const start = html.indexOf("[", marker);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(html.slice(start, i + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeFormEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (_, token: string) => {
    const key = token.toLowerCase();
    if (key.startsWith("#x")) return safeCodePoint(parseInt(key.slice(2), 16));
    if (key.startsWith("#")) return safeCodePoint(parseInt(key.slice(1), 10));
    return NAMED_ENTITIES[key] ?? `&${token};`;
  });
}

export function cleanFormText(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  return decodeFormEntities(value.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Cleans Google Forms text while preserving intentional line breaks, paragraphs,
 * numbered sub-lists, and indentation used in prompts, passages, and descriptions.
 */
export function cleanFormMultilineText(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const withBreaks = value
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  const decoded = decodeFormEntities(withBreaks);
  const lines = decoded.split("\n").map((line) => line.replace(/[ \t\f\v]+/g, " ").trim());
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function readOptions(rawOptions: unknown): string[] {
  if (!Array.isArray(rawOptions)) return [];
  return rawOptions
    .map((opt) => {
      if (typeof opt === "string") return cleanFormText(opt);
      if (Array.isArray(opt)) return cleanFormText(opt[0]) || cleanFormText(opt[1]);
      return "";
    })
    .filter((opt) => opt.length > 0);
}

const TYPE_LABEL: Record<number, string> = {
  13: "caricamento file",
  11: "immagine",
  12: "video",
};

/**
 * Parses the form page HTML. Throws a teacher-friendly error when the page does
 * not contain the public form payload (private form, ended form, wrong URL).
 */
/** Collects candidate image URLs buried anywhere inside a form item. */
function collectImageUrls(value: unknown, found: string[], depth = 0): void {
  if (depth > 16) return;
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return;
    if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(s)) {
      if (!found.includes(s)) found.push(s);
      return;
    }
    if (/^https:\/\/[^"\s<>]+$/i.test(s)) {
      try {
        const parsed = new URL(s);
        if (parsed.protocol !== "https:" || parsed.username || parsed.password) return;
        const host = parsed.hostname.toLowerCase();
        const isTrustedGoogleImageHost =
          host.endsWith(".googleusercontent.com") ||
          host.endsWith(".ggpht.com") ||
          host === "docs.google.com" ||
          host === "forms.google.com";
        const hasImageExt = /\.(png|jpe?g|gif|webp|avif)$/i.test(parsed.pathname);
        if ((isTrustedGoogleImageHost || hasImageExt) && !found.includes(s)) {
          found.push(s);
        }
      } catch {
        // Ignore malformed URLs inside FB_PUBLIC_LOAD_DATA_
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collectImageUrls(v, found, depth + 1);
  } else if (value && typeof value === "object") {
    for (const k of Object.keys(value as Record<string, unknown>)) {
      collectImageUrls((value as Record<string, unknown>)[k], found, depth + 1);
    }
  }
}

/** Returns the first image URL found inside a Google Form item (or ""). */
function extractItemImage(item: unknown): string {
  const found: string[] = [];
  collectImageUrls(item, found);
  return found[0] || "";
}

export function parseFormHtml(html: string, sourceUrl = ""): LinkedFormPayload {
  const data = extractPublicLoadData(html);
  if (!data) {
    throw new Error(
      "Il link non contiene le domande: il modulo non è pubblico oppure richiede l'accesso. In Google Moduli apri “Invia” → “Chiunque abbia il link” e riprova."
    );
  }

  const block = Array.isArray(data[1]) ? (data[1] as any[]) : null;
  const items = Array.isArray(block?.[1]) ? (block![1] as any[]) : [];
  const title = cleanFormText(block?.[8]) || "Modulo Google";
  const description = cleanFormMultilineText(block?.[0]) || undefined;

  const questions: LinkedFormQuestion[] = [];
  const skipped: string[] = [];
  const usedIds = new Set<string>();
  let section: string | undefined;
  let sectionId: string | undefined;
  let sectionDescription: string | undefined;
  let sectionSeq = 0;
  let pendingImage = "";
  let pendingBlocks: LinkedFormIntroBlock[] = [];

  items.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const type = Number(item[3]);
    const text = cleanFormMultilineText(item[1]) || cleanFormMultilineText(item[10]?.[1]);
    const itemDesc = cleanFormMultilineText(item[2]);
    const config = Array.isArray(item[4]) ? (item[4] as any[]) : [];

    // Items without an answer entry are visual blocks: section headers (8),
    // title/description text blocks (6), images (11), videos (12).
    if (config.length === 0) {
      if (type === 11) {
        const img = extractItemImage(item);
        if (img) pendingImage = img;
        if (text || itemDesc) {
          pendingBlocks.push({
            ...(text ? { title: text } : {}),
            ...(itemDesc ? { body: itemDesc } : {}),
          });
        }
        return;
      }
      if (type === 12) return;
      if (type === 6) {
        if (text || itemDesc) {
          pendingBlocks.push({
            ...(text ? { title: text } : {}),
            ...(itemDesc ? { body: itemDesc } : {}),
          });
        }
        return;
      }
      if (type === 8 || text) {
        sectionSeq += 1;
        sectionId = `pb_${sectionSeq}_${index}`;
        section = text || `Sezione ${sectionSeq + 1}`;
        sectionDescription = itemDesc || undefined;
      }
      return;
    }

    if (type === 13) {
      skipped.push(`“${text || `Domanda ${index + 1}`}”: caricamento file, non importabile.`);
      pendingImage = "";
      return;
    }

    const entry = config[0] || [];
    let id = String(entry[0] ?? `item_${index}`);
    if (usedIds.has(id)) id = `${id}_${index}`;
    usedIds.add(id);

    const rawOptList = Array.isArray(entry[1]) ? (entry[1] as any[]) : [];
    const hasOther = rawOptList.some((opt) => Array.isArray(opt) && Number(opt[4]) === 1);
    const options = readOptions(
      rawOptList.filter((opt) => !(Array.isArray(opt) && Number(opt[4]) === 1))
    );
    const required = config.some((cfg: any) => Number(cfg?.[2]) === 1);

    let kind: LinkedQuestionKind = "open";
    let note: string | undefined;
    let shortAnswer: boolean | undefined;
    let choiceType: ExamChoiceType | undefined;
    let inputType: ExamInputType | undefined;
    let gridMeta: ExamGridDefinition | undefined;
    let scaleMeta: ExamScaleDefinition | undefined;

    switch (type) {
      case 0:
        kind = "open";
        shortAnswer = true;
        break;
      case 1:
        kind = "open";
        break;
      case 2:
        kind = "mc";
        choiceType = "RADIO";
        break;
      case 3:
        kind = "mc";
        choiceType = "DROP_DOWN";
        break;
      case 4:
        kind = "checkbox";
        choiceType = "CHECKBOX";
        break;
      case 5: {
        kind = "scale";
        const nums = options.map((o) => Number(o)).filter((n) => Number.isInteger(n));
        if (nums.length >= 2) {
          const low = Math.min(...nums);
          const high = Math.max(...nums);
          const lowLabel = Array.isArray(entry[3]) ? cleanFormText(entry[3][0]) : "";
          const highLabel = Array.isArray(entry[3]) ? cleanFormText(entry[3][1]) : "";
          scaleMeta = {
            low,
            high,
            ...(lowLabel ? { lowLabel } : {}),
            ...(highLabel ? { highLabel } : {}),
          };
        }
        break;
      }
      case 7: {
        kind = "grid";
        const rows = config
          .map((rowCfg: any) =>
            Array.isArray(rowCfg?.[3]) ? cleanFormText(rowCfg[3][0]) : ""
          )
          .filter((r: string) => r.length > 0);
        const cols = readOptions(entry[1]);
        const isCheckboxGrid = Array.isArray(entry[11]) && Number(entry[11][0]) === 1;
        if (rows.length > 0 && cols.length > 0) {
          gridMeta = { rows, columns: cols, type: isCheckboxGrid ? "CHECKBOX" : "RADIO" };
        }
        break;
      }
      case 9:
        kind = "open";
        inputType = "date";
        break;
      case 10:
        kind = "open";
        inputType = "time";
        break;
      default:
        if (options.length >= 2) {
          kind = "mc";
          choiceType = "RADIO";
        }
        break;
    }

    if (!text) {
      const label = TYPE_LABEL[type];
      skipped.push(
        label
          ? `Elemento ${index + 1} (${label}) saltato.`
          : `Elemento ${index + 1} senza testo, saltato.`
      );
      pendingImage = "";
      return;
    }

    const inlineImage = extractItemImage(item);
    const image = normalizeQuestionImage(inlineImage || pendingImage);
    pendingImage = "";
    const attachedBlocks = pendingBlocks.length > 0 ? pendingBlocks : undefined;
    pendingBlocks = [];

    questions.push({
      id,
      kind,
      question: text,
      ...(itemDesc ? { description: itemDesc } : {}),
      options: kind === "mc" || kind === "checkbox" ? options : [],
      ...(choiceType ? { choiceType } : {}),
      ...(hasOther && (kind === "mc" || kind === "checkbox") ? { hasOther: true } : {}),
      required,
      order: questions.length + 1,
      ...(section ? { section } : {}),
      ...(section && sectionId ? { sectionId } : {}),
      ...(section && sectionDescription ? { sectionDescription } : {}),
      ...(attachedBlocks ? { introBlocks: attachedBlocks } : {}),
      ...(shortAnswer ? { shortAnswer: true } : {}),
      ...(inputType ? { inputType } : {}),
      ...(gridMeta ? { grid: gridMeta } : {}),
      ...(scaleMeta ? { scale: scaleMeta } : {}),
      ...(note ? { note } : {}),
      ...(image ? { image } : {}),
    });
  });

  if (questions.length === 0) {
    throw new Error("Il modulo non contiene domande importabili (solo immagini o titoli).");
  }

  return {
    title,
    ...(description ? { description } : {}),
    questions,
    skipped,
    importedVia: "link",
    sourceUrl,
  };
}

// ---------------------------------------------------------------------------
// Answer key from the official Forms API (FORMS_API_KEY) or an Apps Script
// Web App: both can see the quiz key, which the public page never publishes.
// ---------------------------------------------------------------------------

export interface FormsApiAnswerKeyItem {
  id: string;
  title: string;
  kindHint: "mc" | "open";
  options: string[];
  correctIndex?: number;
  correctValues?: string[];
  points?: number;
  expectedText?: string;
}

/** Reads the JSON returned by GET forms.googleapis.com/v1/forms/{id}. */
export function parseFormsApiForm(apiForm: unknown): {
  title?: string;
  items: FormsApiAnswerKeyItem[];
} {
  const raw = apiForm as any;
  const rawItems = Array.isArray(raw?.items) ? raw.items : [];
  const items: FormsApiAnswerKeyItem[] = [];

  rawItems.forEach((item: any, index: number) => {
    if (!item || typeof item !== "object") return;

    if (item.pageBreakItem || item.sectionHeaderItem) return;
    if (!item.questionItem) return;

    const question = item.questionItem.question || {};
    const grading = question.grading || {};
    const optionRaw =
      (question.choiceQuestion && question.choiceQuestion.options) ||
      (question.checkboxQuestion && question.checkboxQuestion.options) ||
      null;

    let options: string[] = [];
    let correctIndex: number | undefined;
    let correctValues: string[] | undefined;
    let kindHint: "mc" | "open" = "open";

    const answerValues = Array.isArray(grading.correctAnswers && grading.correctAnswers.answers)
      ? grading.correctAnswers.answers.map((a: any) => cleanFormText(a && a.value)).filter(Boolean)
      : [];

    if (Array.isArray(optionRaw)) {
      // Track the correct flag on the unfiltered list, then drop empty labels.
      const known = optionRaw
        .map((o: any) => ({ text: cleanFormText(o && o.value), correct: (o && o.isCorrect) === true }))
        .filter((o: { text: string; correct: boolean }) => o.text);
      options = known.map((o: { text: string }) => o.text);
      kindHint = "mc";
      let firstCorrect = known.findIndex((o: { correct: boolean }) => o.correct);
      let allCorrect = known.filter((o: { correct: boolean }) => o.correct).map((o: { text: string }) => o.text);

      // Google Forms API v1 stores quiz keys inside grading.correctAnswers.answers[].value
      if (firstCorrect < 0 && answerValues.length > 0) {
        const normalizedAnswers = new Set(answerValues.map((a: string) => a.toLowerCase()));
        const matchedIndices: number[] = [];
        options.forEach((optText, optIdx) => {
          if (normalizedAnswers.has(optText.toLowerCase())) {
            matchedIndices.push(optIdx);
          }
        });
        if (matchedIndices.length > 0) {
          firstCorrect = matchedIndices[0];
          allCorrect = matchedIndices.map((optIdx) => options[optIdx]);
        }
      }

      if (firstCorrect >= 0) {
        correctIndex = firstCorrect;
        if (allCorrect.length > 1) {
          correctValues = allCorrect;
        }
      }
    }

    items.push({
      id: String(item.itemId ?? `api_${index}`),
      title: cleanFormText(item.title),
      kindHint,
      options,
      ...(correctIndex !== undefined ? { correctIndex } : {}),
      ...(correctValues ? { correctValues } : {}),
      ...(typeof grading.pointValue === "number" && grading.pointValue > 0 ? { points: grading.pointValue } : {}),
      ...(answerValues.length > 0 ? { expectedText: answerValues[0] } : {}),
    });
  });

  const title = cleanFormText(raw && raw.title);
  return { ...(title ? { title } : {}), items };
}

/**
 * Merges an answer-key source into an already parsed form. Questions are matched
 * by entry id first (itemId == entry.<id>) and by normalized title as fallback.
 * Never throws: importing questions must stay possible without a key.
 */
export function applyFormDataAnswerKey(
  form: LinkedFormPayload,
  apiForm: unknown,
  source: LinkedFormKeySource
): LinkedFormPayload {
  try {
    const { items } = parseFormsApiForm(apiForm);
    if (items.length === 0) return form;

    const byId = new Map<string, FormsApiAnswerKeyItem>();
    const byTitle = new Map<string, FormsApiAnswerKeyItem>();
    items.forEach((it) => {
      if (it.id) byId.set(it.id, it);
      const key = matchKey(it.title);
      if (key) byTitle.set(key, it);
    });

    let matched = 0;
    let updated = 0;
    const questions = form.questions.map((q) => {
      const found = byId.get(q.id) || byTitle.get(matchKey(q.question));
      if (!found) return q;

      let note = q.note;
      let correctIndex = typeof found.correctIndex === "number" ? found.correctIndex : undefined;
      const isChoiceKind = q.kind === "mc" || q.kind === "checkbox";

      if (isChoiceKind) {
        if (typeof correctIndex === "number" && (correctIndex < 0 || correctIndex >= q.options.length)) {
          correctIndex = undefined;
        }
        if (typeof correctIndex === "number" && found.correctValues && found.correctValues.length > 1) {
          note = `Risposte accettate dal modulo: ${found.correctValues.join(" · ")}`;
        }
      } else {
        correctIndex = undefined;
      }

      if (!note && found.expectedText && (q.kind === "open" || q.kind === "scale")) {
        note = `Risposta breve attesa dal modulo: ${found.expectedText}`;
      }

      const points = typeof found.points === "number" && found.points > 0 ? found.points : q.points;

      if (correctIndex === undefined && points === q.points && note === q.note) return q;
      updated++;
      if (correctIndex !== undefined) matched++;
      return {
        ...q,
        ...(correctIndex !== undefined ? { correctIndex } : {}),
        ...(points !== undefined ? { points } : {}),
        ...(note !== q.note && note ? { note } : {}),
      };
    });

    if (updated === 0) return form;
    return {
      ...form,
      questions,
      ...(matched > 0 ? { keySource: source, keyedCount: matched } : {}),
    };
  } catch {
    return form;
  }
}

/** Validates and normalizes an untrusted LinkedFormPayload (Apps Script output). */
export function normalizeLinkedFormPayload(input: unknown): LinkedFormPayload | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as any;
  if (!Array.isArray(raw.questions)) return null;

  const validKinds: LinkedQuestionKind[] = ["mc", "checkbox", "open", "scale", "grid"];
  const usedIds = new Set<string>();
  const questions: LinkedFormQuestion[] = [];
  let keyed = 0;

  raw.questions.forEach((q: any, index: number) => {
    if (!q || typeof q !== "object") return;
    const question = cleanFormMultilineText(q.question);
    if (!question) return;

    const kind = validKinds.includes(q.kind) ? (q.kind as LinkedQuestionKind) : "open";
    const options = Array.isArray(q.options)
      ? (q.options as unknown[]).map((o) => cleanFormText(o)).filter((o: string) => o.length > 0)
      : [];

    const rawId = String(q.id ?? "").trim();
    const id = rawId && !usedIds.has(rawId) ? rawId : `item_${index}`;
    usedIds.add(id);

    const rawCorrect = q.correctIndex;
    const hasStrictIndex =
      (typeof rawCorrect === "number" && Number.isInteger(rawCorrect)) ||
      (typeof rawCorrect === "string" && /^\d+$/.test(rawCorrect.trim()));
    const parsedCorrect = hasStrictIndex ? Number(rawCorrect) : NaN;
    const correctIndex =
      (kind === "mc" || kind === "checkbox") &&
      Number.isInteger(parsedCorrect) &&
      parsedCorrect >= 0 &&
      parsedCorrect < options.length
        ? parsedCorrect
        : undefined;
    if (correctIndex !== undefined) keyed++;

    const points = Number.isFinite(Number(q.points)) && Number(q.points) > 0 ? Number(q.points) : undefined;
    const section = cleanFormText(q.section);
    const sectionId = cleanFormText(q.sectionId);
    const sectionDescription = cleanFormMultilineText(q.sectionDescription);
    const description = cleanFormMultilineText(q.description);
    const explanation = cleanFormMultilineText(q.explanation);
    const rawChoiceType = String(q.choiceType || "").toUpperCase();
    const choiceType: ExamChoiceType | undefined =
      rawChoiceType === "RADIO" || rawChoiceType === "CHECKBOX" || rawChoiceType === "DROP_DOWN"
        ? (rawChoiceType as ExamChoiceType)
        : undefined;
    const rawInputType = String(q.inputType || "").toLowerCase();
    const inputType: ExamInputType | undefined =
      rawInputType === "date" || rawInputType === "time" || rawInputType === "datetime"
        ? (rawInputType as ExamInputType)
        : undefined;
    const grid: ExamGridDefinition | undefined =
      q.grid && Array.isArray(q.grid.rows) && Array.isArray(q.grid.columns)
        ? {
            rows: q.grid.rows.map((r: unknown) => cleanFormText(r)).filter(Boolean),
            columns: q.grid.columns.map((c: unknown) => cleanFormText(c)).filter(Boolean),
            type: String(q.grid.type || "").toUpperCase() === "CHECKBOX" ? "CHECKBOX" : "RADIO",
          }
        : undefined;
    const scale: ExamScaleDefinition | undefined =
      q.scale && Number.isFinite(Number(q.scale.low)) && Number.isFinite(Number(q.scale.high))
        ? {
            low: Number(q.scale.low),
            high: Number(q.scale.high),
            ...(cleanFormText(q.scale.lowLabel) ? { lowLabel: cleanFormText(q.scale.lowLabel) } : {}),
            ...(cleanFormText(q.scale.highLabel) ? { highLabel: cleanFormText(q.scale.highLabel) } : {}),
          }
        : undefined;
    const introBlocks: LinkedFormIntroBlock[] = Array.isArray(q.introBlocks)
      ? q.introBlocks
          .map((b: any) => ({
            ...(cleanFormMultilineText(b?.title) ? { title: cleanFormMultilineText(b?.title) } : {}),
            ...(cleanFormMultilineText(b?.body) ? { body: cleanFormMultilineText(b?.body) } : {}),
          }))
          .filter((b: LinkedFormIntroBlock) => Boolean(b.title || b.body))
      : [];
    const orderVal = Number(q.order);
    const image = normalizeQuestionImage(q.image);

    questions.push({
      id,
      kind,
      question,
      ...(description ? { description } : {}),
      options,
      ...(choiceType ? { choiceType } : {}),
      ...(q.hasOther === true ? { hasOther: true } : {}),
      required: q.required === true,
      ...(Number.isInteger(orderVal) && orderVal > 0 ? { order: orderVal } : { order: questions.length + 1 }),
      ...(section ? { section } : {}),
      ...(section && sectionId ? { sectionId } : {}),
      ...(section && sectionDescription ? { sectionDescription } : {}),
      ...(introBlocks.length > 0 ? { introBlocks } : {}),
      ...(q.shortAnswer === true ? { shortAnswer: true } : {}),
      ...(inputType ? { inputType } : {}),
      ...(grid && grid.rows.length > 0 && grid.columns.length > 0 ? { grid } : {}),
      ...(scale ? { scale } : {}),
      ...(explanation ? { explanation } : {}),
      ...(correctIndex !== undefined ? { correctIndex } : {}),
      ...(points !== undefined ? { points } : {}),
      ...(image ? { image } : {}),
      ...(cleanFormMultilineText(q.note) ? { note: cleanFormMultilineText(q.note) } : {}),
    });
  });

  if (questions.length === 0) return null;

  const title = cleanFormText(raw.title) || "Modulo Google";
  const description = cleanFormMultilineText(raw.description);
  const skipped = Array.isArray(raw.skipped)
    ? (raw.skipped as unknown[]).map((s) => cleanFormText(s)).filter(Boolean)
    : [];

  const importedVia: LinkedFormOrigin = raw.importedVia === "google" ? "google" : "script";
  const rawSourceUrl = cleanFormText(raw.sourceUrl);
  let safeSourceUrl = "";
  if (rawSourceUrl) {
    try {
      const parsedSource = new URL(rawSourceUrl);
      if (parsedSource.protocol === "https:") {
        safeSourceUrl = parsedSource.toString();
      }
    } catch {
      safeSourceUrl = "";
    }
  }

  return {
    title,
    ...(description ? { description } : {}),
    questions,
    skipped,
    ...(cleanFormText(raw.scriptVersion) ? { scriptVersion: cleanFormText(raw.scriptVersion) } : {}),
    importedVia,
    sourceUrl: safeSourceUrl,
    ...(keyed > 0 ? { keySource: "script" as LinkedFormKeySource, keyedCount: keyed } : {}),
  };
}

function optionLetter(index: number): string {
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/**
 * Returns the clean visible subtitle/instructions written by the teacher in
 * Google Forms (without duplicating native `grid` rows or `scale` widgets).
 */
function buildVisibleQuestionDescription(q: LinkedFormQuestion): string | undefined {
  const clean = (q.description || "").trim();
  return clean || undefined;
}

/**
 * Converts the read form plus the correct answers chosen by the teacher into
 * exam JSON. Preserves the Google Form's description, sections, standalone
 * text blocks, native interactive grids & linear scales, multiline formatting,
 * and exact question order.
 */
export function buildExamFromLinkedForm(
  form: LinkedFormPayload,
  correctIndexById: Record<string, number | null> = {},
  options: { fallbackTitle?: string } = {}
): GoogleFormsImportResult {
  const title = (options.fallbackTitle || "").trim() || form.title || "Attività importata da Google Moduli";
  const formDescription = (form.description || "").trim() || undefined;
  const warnings: string[] = [...form.skipped];
  const multipleChoice: Record<string, unknown>[] = [];
  const openEnded: Record<string, unknown>[] = [];
  // Figures live in one map at the root: the questions stay readable in the
  // JSON editor instead of carrying kilobytes of base64 each.
  const images: Record<string, string> = {};
  let imageCount = 0;

  const hasSections = form.questions.some((q) => Boolean(q.section && q.section.trim()));
  type QuizSectionBucket = {
    key: string;
    sectionId?: string;
    title: string;
    description?: string;
    multipleChoice: Record<string, unknown>[];
    openEnded: Record<string, unknown>[];
  };
  const sectionBuckets: QuizSectionBucket[] = [];
  const getOrCreateSectionBucket = (
    secTitle: string,
    secDesc?: string,
    secId?: string
  ): QuizSectionBucket => {
    const cleanTitle = secTitle.trim() || title;
    const cleanDesc = (secDesc || "").trim() || undefined;
    const cleanId = (secId || "").trim() || undefined;
    const prev = sectionBuckets[sectionBuckets.length - 1];
    if (
      prev &&
      (cleanId ? prev.sectionId === cleanId : !prev.sectionId && prev.title === cleanTitle && prev.description === cleanDesc)
    ) {
      return prev;
    }
    const bucket: QuizSectionBucket = {
      key: `sec_${sectionBuckets.length + 1}`,
      ...(cleanId ? { sectionId: cleanId } : {}),
      title: cleanTitle,
      ...(cleanDesc ? { description: cleanDesc } : {}),
      multipleChoice: [],
      openEnded: [],
    };
    sectionBuckets.push(bucket);
    return bucket;
  };

  let seenOpen = false;
  let hasInterleavedOrder = false;

  form.questions.forEach((q, index) => {
    const number = index + 1;
    const itemOrder = typeof q.order === "number" && q.order > 0 ? q.order : number;
    // Il numero del titolo ("12. …") è già reso dall'app: qui si toglie per non
    // vedere "12. 12. …" nella prova dello studente.
    const questionText = stripQuestionNumbering(q.question);
    const shortName = questionText.length > 60 ? `${questionText.slice(0, 60)}...` : questionText;
    const visibleDescription = buildVisibleQuestionDescription(q);
    const introBlocks =
      Array.isArray(q.introBlocks) && q.introBlocks.length > 0 ? q.introBlocks : undefined;

    // Teacher override wins, including explicit clear (-1 or null); auto-read key is fallback only when untouched.
    const hasTeacherDecision = Object.prototype.hasOwnProperty.call(correctIndexById, q.id);
    const overrideVal = hasTeacherDecision ? correctIndexById[q.id] : undefined;
    const chosen = hasTeacherDecision
      ? typeof overrideVal === "number" && overrideVal >= 0
        ? overrideVal
        : undefined
      : q.correctIndex;
    const hasOptions = q.options.length >= 2;
    const hasAnswer = typeof chosen === "number" && Number.isInteger(chosen) && chosen >= 0 && chosen < q.options.length;

    const targetBucket = hasSections
      ? getOrCreateSectionBucket(
          q.section || title,
          q.section ? q.sectionDescription : undefined,
          q.section ? q.sectionId : "__initial_section__"
        )
      : null;

    if ((q.kind === "mc" || q.kind === "checkbox") && hasOptions && hasAnswer) {
      if (seenOpen) hasInterleavedOrder = true;
      const id = `gf_mc_${multipleChoice.length + 1}`;
      if (q.image) {
        images[id] = q.image;
        imageCount++;
      }
      const mcItem: Record<string, unknown> = {
        id,
        question: questionText,
        ...(visibleDescription ? { description: visibleDescription } : {}),
        ...(introBlocks ? { introBlocks } : {}),
        options: q.options,
        correctIndex: chosen,
        ...(q.choiceType === "DROP_DOWN" ? { choiceType: "DROP_DOWN" } : {}),
        ...(q.required ? { required: true } : {}),
        ...(q.explanation ? { explanation: q.explanation } : {}),
        ...(q.points !== undefined && q.points !== 1 ? { weight: q.points } : {}),
        order: itemOrder,
      };
      multipleChoice.push(mcItem);
      if (targetBucket) targetBucket.multipleChoice.push(mcItem);
      if (q.kind === "checkbox") {
        warnings.push(
          `Domanda ${number} “${shortName}”: caselle multiple, uso come corretta solo “${q.options[chosen]}” (${optionLetter(chosen)}).`
        );
      }
      return;
    }

    seenOpen = true;

    const hasNativeChoice = (q.kind === "mc" || q.kind === "checkbox") && hasOptions;
    const resolvedChoiceType: ExamChoiceType =
      q.choiceType || (q.kind === "checkbox" ? "CHECKBOX" : "RADIO");
    const nativeChoice: ExamChoiceDefinition | undefined = hasNativeChoice
      ? {
          options: q.options,
          type: resolvedChoiceType,
          ...(q.hasOther ? { hasOther: true } : {}),
        }
      : undefined;

    const hasNativeGrid =
      q.kind === "grid" &&
      Boolean(q.grid && Array.isArray(q.grid.rows) && q.grid.rows.length > 0 && Array.isArray(q.grid.columns) && q.grid.columns.length > 0);
    const hasNativeScale =
      q.kind === "scale" &&
      Boolean(q.scale && Number.isFinite(q.scale.low) && Number.isFinite(q.scale.high) && q.scale.high >= q.scale.low);
    const hasNativeInputType = q.inputType === "date" || q.inputType === "time" || q.inputType === "datetime";

    // Do not leak verbose structural boilerplate into student-visible `criteria`
    // when the question renders as a native interactive choice, grid, scale, or date/time widget.
    const criteria =
      hasNativeChoice || hasNativeGrid || hasNativeScale || hasNativeInputType
        ? undefined
        : q.note || undefined;

    const openId = `gf_oe_${openEnded.length + 1}`;
    if (q.image) {
      images[openId] = q.image;
      imageCount++;
    }
    const openItem: Record<string, unknown> = {
      id: openId,
      question: questionText,
      ...(visibleDescription ? { description: visibleDescription } : {}),
      ...(introBlocks ? { introBlocks } : {}),
      ...(nativeChoice ? { choice: nativeChoice } : {}),
      ...(hasNativeGrid ? { grid: q.grid } : {}),
      ...(hasNativeScale ? { scale: q.scale } : {}),
      ...(hasNativeInputType ? { inputType: q.inputType } : {}),
      ...(q.shortAnswer && !hasNativeChoice && !hasNativeInputType ? { shortAnswer: true } : {}),
      ...(q.required ? { required: true } : {}),
      ...(criteria ? { criteria } : {}),
      ...(q.points !== undefined && q.points !== 1 ? { weight: q.points } : {}),
      order: itemOrder,
    };
    openEnded.push(openItem);
    if (targetBucket) targetBucket.openEnded.push(openItem);
  });

  if (imageCount > 0) {
    warnings.push(`Immagini incluse nel quiz: ${imageCount}. Controlla nel riepilogo che ogni figura sia sopra la domanda giusta.`);
  }

  if (multipleChoice.length === 0 && openEnded.length === 0) {
    throw new Error("Nessuna domanda valida trovata nel modulo.");
  }

  const examPayload: Record<string, unknown> = hasSections
    ? {
        title,
        ...(formDescription ? { description: formDescription } : {}),
        preserveOrder: true,
        sections: sectionBuckets.map((sec) => ({
          title: sec.title,
          ...(sec.description ? { description: sec.description } : {}),
          ...(sec.multipleChoice.length > 0 ? { multipleChoice: sec.multipleChoice } : {}),
          ...(sec.openEnded.length > 0 ? { openEnded: sec.openEnded } : {}),
        })),
        ...(imageCount > 0 ? { images } : {}),
      }
    : {
        title,
        ...(formDescription ? { description: formDescription } : {}),
        ...(hasInterleavedOrder ? { preserveOrder: true } : {}),
        multipleChoice,
        openEnded,
        ...(imageCount > 0 ? { images } : {}),
      };

  const examJson = JSON.stringify(examPayload, null, 2);

  return {
    examJson,
    title,
    examType: "Quiz",
    questionCount: multipleChoice.length + openEnded.length,
    multipleChoiceCount: multipleChoice.length,
    openEndedCount: openEnded.length,
    warnings,
  };
}
