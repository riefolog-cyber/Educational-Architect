import { QuizExam, WorkbookExam } from "../types";
import { normalizeQuestionImage } from "./googleFormsLink";

function sanitizeImagesMap(rawImages: unknown): Record<string, string> | undefined {
  if (!rawImages || typeof rawImages !== "object" || Array.isArray(rawImages)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawImages as Record<string, unknown>)) {
    const key = String(k || "").trim();
    if (!key) continue;
    const safe = normalizeQuestionImage(v);
    if (safe) out[key] = safe;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export interface ExamCorrectionResult {
  success: boolean;
  correctedJson: string;
  correctedObj: QuizExam | WorkbookExam | null;
  detectedType: "Quiz" | "Workbook";
  title: string;
  changes: string[];
  warnings?: string[];
  missingAnswerKeysCount?: number;
  summaryNotice: string;
  originalError?: string;
}

/**
 * Preserves didactic and interactive question metadata (weight, grading criteria,
 * Google Forms choice/grid/scale/inputType/required/shortAnswer/description/introBlocks/order)
 * through normalization. Weight 1 (default) is omitted to keep JSON lean.
 */
function preservedDidacticFields(q: any): Record<string, any> {
  const out: Record<string, any> = {};
  const w = Number(q?.weight ?? q?.peso);
  if (Number.isFinite(w) && w > 0 && w !== 1) out.weight = w;
  const c =
    typeof q?.criteria === "string" && q.criteria.trim()
      ? q.criteria.trim()
      : typeof q?.criteri === "string" && q.criteri.trim()
        ? q.criteri.trim()
        : "";
  if (c) out.criteria = c;

  if (typeof q?.description === "string" && q.description.trim()) {
    out.description = q.description.trim();
  }
  if (typeof q?.required === "boolean") {
    out.required = q.required;
  }
  if (q?.shortAnswer === true) {
    out.shortAnswer = true;
  }
  if (q?.inputType === "date" || q?.inputType === "time" || q?.inputType === "datetime") {
    out.inputType = q.inputType;
  }
  const rawChoiceType = String(q?.choiceType || "").toUpperCase();
  if (rawChoiceType === "RADIO" || rawChoiceType === "DROP_DOWN" || rawChoiceType === "CHECKBOX") {
    out.choiceType = rawChoiceType;
  }
  if (typeof q?.order === "number" && Number.isFinite(q.order)) {
    out.order = q.order;
  }
  if (q?.choice && typeof q.choice === "object" && Array.isArray(q.choice.options) && q.choice.options.length > 0) {
    const ct = String(q.choice.type || "RADIO").toUpperCase();
    out.choice = {
      type: ct === "CHECKBOX" || ct === "DROP_DOWN" ? ct : "RADIO",
      options: q.choice.options.map((o: any) => String(o ?? "").trim()).filter(Boolean),
      ...(q.choice.hasOther === true ? { hasOther: true } : {}),
    };
  }
  if (
    q?.grid &&
    typeof q.grid === "object" &&
    Array.isArray(q.grid.rows) &&
    q.grid.rows.length > 0 &&
    Array.isArray(q.grid.columns) &&
    q.grid.columns.length > 0
  ) {
    out.grid = {
      type: String(q.grid.type || "RADIO").toUpperCase() === "CHECKBOX" ? "CHECKBOX" : "RADIO",
      rows: q.grid.rows.map((r: any) => String(r ?? "").trim()).filter(Boolean),
      columns: q.grid.columns.map((col: any) => String(col ?? "").trim()).filter(Boolean),
    };
  }
  if (q?.scale && typeof q.scale === "object" && Number.isFinite(Number(q.scale.low)) && Number.isFinite(Number(q.scale.high))) {
    out.scale = {
      low: Number(q.scale.low),
      high: Number(q.scale.high),
      ...(typeof q.scale.lowLabel === "string" && q.scale.lowLabel.trim() ? { lowLabel: q.scale.lowLabel.trim() } : {}),
      ...(typeof q.scale.highLabel === "string" && q.scale.highLabel.trim() ? { highLabel: q.scale.highLabel.trim() } : {}),
      ...(q.scale.kind === "rating" || q.scale.kind === "linear" ? { kind: q.scale.kind } : {}),
    };
  }
  if (Array.isArray(q?.introBlocks) && q.introBlocks.length > 0) {
    const cleanBlocks = q.introBlocks
      .filter((b: any) => b && typeof b === "object" && (String(b.title || "").trim() || String(b.body || "").trim()))
      .map((b: any) => ({
        ...(typeof b.title === "string" && b.title.trim() ? { title: b.title.trim() } : {}),
        ...(typeof b.body === "string" && b.body.trim() ? { body: b.body.trim() } : {}),
      }));
    if (cleanBlocks.length > 0) out.introBlocks = cleanBlocks;
  }
  return out;
}

/**
 * Strips markdown fences, quotes, and common formatting artifacts
 */
function cleanRawJsonText(rawText: string): string {  if (!rawText) return "";
  // Remove BOM if present
  let text = rawText.replace(/^\uFEFF/, "").trim();

  // If the model/UI wrapped the JSON in markdown fences, extract the largest
  // fenced block. Handles ```json ... ``` or ``` ... ``` even with prose around.
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)\s*```/gi;
  const blocks: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(text)) !== null) {
    if (m[1] && m[1].trim()) blocks.push(m[1].trim());
  }
  if (blocks.length > 0) {
    // Prefer the longest block (most likely the real JSON)
    text = blocks.sort((a, b) => b.length - a.length)[0].trim();
  } else if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }

  return text;
}

function getErrorPosition(errMessage: string): number | null {
  const m = /position\s+(\d+)/i.exec(errMessage)
    || /column\s+(\d+)/i.exec(errMessage)
    || /at\s+position\s+(\d+)/i.exec(errMessage);
  if (m) {
    const n = parseInt(m[1], 10);
    return isNaN(n) ? null : n;
  }
  return null;
}

function describeJsonError(errMessage: string, text: string): string {
  const pos = getErrorPosition(errMessage);
  if (pos === null || !text) return errMessage;
  const window = 90;
  const start = Math.max(0, pos - window);
  const end = Math.min(text.length, pos + window);
  const snippet = text.slice(start, end).replace(/\n/g, "\\n");
  const pointerOffset = Math.min(pos - start, snippet.length);
  const pointer = " ".repeat(Math.max(0, pointerOffset)) + "^";
  // Compute line/col for friendlier message
  const uptoPos = text.slice(0, Math.min(pos, text.length));
  const line = (uptoPos.match(/\n/g) || []).length + 1;
  const col = pos - (uptoPos.lastIndexOf("\n") + 1) + 1;
  return `${errMessage} (riga ${line}, col ${col}). Contesto: "...${snippet}..." ${pointer}`;
}

/** Extract outermost { ... } or [ ... ] when prose surrounds the JSON. */
function extractOutermostJson(text: string): string {
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");
  let start = -1;
  if (firstBrace !== -1 && firstBracket !== -1) start = Math.min(firstBrace, firstBracket);
  else start = firstBrace !== -1 ? firstBrace : firstBracket;
  if (start === -1) return text;
  const lastBrace = text.lastIndexOf("}");
  const lastBracket = text.lastIndexOf("]");
  const end = Math.max(lastBrace, lastBracket);
  if (end === -1 || end <= start) return text;
  const candidate = text.slice(start, end + 1);
  // Only use extraction if it looks plausible (balanced-ish, decent length)
  if (candidate.length > 20) return candidate.trim();
  return text;
}

function normalizeSmartQuotes(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/\u00A0/g, " ");
}

/** Remove // and block comments that appear outside JSON strings. */
function stripCommentsOutsideStrings(text: string): string {
  let out = "";
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1] || "";
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === "/" && next === "/") {
      // Skip to end of line
      while (i < text.length && text[i] !== "\n") i++;
      if (i < text.length) out += "\n";
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++; // skip closing '/'
      out += " ";
      continue;
    }
    out += c;
  }
  return out;
}

/** Quote unquoted object keys: { title: ... } -> { "title": ... } (outside strings). */
function quoteUnquotedKeys(text: string): string {
  let out = "";
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === "'") {
      // Convert single-quoted string to double-quoted (common paste error).
      // Find closing single quote on same logical segment.
      let j = i + 1;
      let inner = "";
      let found = false;
      while (j < text.length) {
        if (text[j] === "\\" && j + 1 < text.length) {
          inner += text[j] + text[j + 1];
          j += 2;
          continue;
        }
        if (text[j] === "'") { found = true; break; }
        if (text[j] === "\n" && inner.length > 300) break;
        inner += text[j];
        j++;
        if (j - i > 5000) break;
      }
      if (found) {
        const escapedInner = inner.replace(/(?<!\\)"/g, '\\"').replace(/\n/g, "\\n");
        out += `"${escapedInner}"`;
        i = j;
        continue;
      }
      out += c;
      continue;
    }
    // Detect unquoted key: word chars directly followed by optional spaces + colon
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      let word = "";
      while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) {
        word += text[j];
        j++;
      }
      let k = j;
      while (k < text.length && /\s/.test(text[k])) k++;
      if (text[k] === ":" && (out.length === 0 || /[{,\s]/.test(out[out.length - 1]) || out.trimEnd().endsWith("{") || out.trimEnd().endsWith(","))) {
        // Check previous non-space char is { or , or start (avoid matching true/false/null inside values)
        if (!["true", "false", "null"].includes(word)) {
          out += `"${word}"`;
          i = j - 1;
          continue;
        }
      }
      out += c;
      continue;
    }
    out += c;
  }
  return out;
}

/** Escape literal newlines/tabs inside JSON strings. */
function escapeLiteralControls(text: string): string {
  let out = "";
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!inStr) {
      if (c === '"') inStr = true;
      out += c;
      continue;
    }
    // inside string
    if (esc) {
      out += c;
      esc = false;
      continue;
    }
    if (c === "\\") {
      out += c;
      esc = true;
      continue;
    }
    if (c === '"') {
      inStr = false;
      out += c;
      continue;
    }
    if (c === "\n") { out += "\\n"; continue; }
    if (c === "\r") { out += "\\r"; continue; }
    if (c === "\t") { out += "\\t"; continue; }
    out += c;
  }
  return out;
}

/**
 * Escape inner unescaped quotes: a " inside a string is a terminator only if
 * followed (after optional spaces) by one of : , } ]. Otherwise escape it.
 * This fixes: "question": "Cosa significa "ciao"?" -> valid JSON.
 */
function escapeInnerQuotes(text: string): string {
  let out = "";
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!inStr) {
      out += c;
      if (c === '"') inStr = true;
      continue;
    }
    if (esc) {
      out += c;
      esc = false;
      continue;
    }
    if (c === "\\") {
      out += c;
      esc = true;
      continue;
    }
    if (c === '"') {
      // Look ahead past spaces/tabs/newlines
      let j = i + 1;
      while (j < text.length && /[ \t\r\n]/.test(text[j])) j++;
      const next = text[j] || "";
      // A real terminator is followed by : , } ] or end-of-text.
      // (Colon covers end-of-key; comma/brackets cover end-of-value.)
      if (next === ":" || next === "," || next === "}" || next === "]" || next === "") {
        out += c;
        inStr = false;
      } else if (next === '"') {
        // Ambiguous: either a missing comma before the next key/value
        // (e.g. {"title":"T" "multipleChoice": []} or ["a" "b"]) or an
        // inner quote directly followed by the real terminator
        // (e.g. "Scegli "A" o "B"", where the inner closing " is adjacent
        // to the terminating "). Disambiguate by checking whether the
        // upcoming quoted segment is followed by a structural delimiter.
        const rest = text.slice(j, j + 220);
        const looksLikeNextToken = /^"[^"\n]{0,200}"\s*[:,}\]]/.test(rest);
        if (looksLikeNextToken) {
          // Missing comma case: this " really ends the current string;
          // insertMissingCommas() below will add the comma.
          out += c;
          inStr = false;
        } else {
          // Inner quote adjacent to terminator: escape and stay in string.
          out += '\\"';
        }
      } else {
        // Inner quote -> escape it and stay inside the string
        out += '\\"';
      }
      continue;
    }
    out += c;
  }
  return out;
}

/** Insert missing commas between properties/items (outside strings). */
function insertMissingCommas(text: string): string {
  // value followed by "key":  -> value, "key":
  // e.g. {"a": 1 "b": 2} or "foo" "bar": (missing comma before next key)
  let res = text.replace(/([0-9\]\}"])\s+("[^"]*"\s*:)/g, "$1, $2");
  // } {  or ] [ or } [  (array/object adjacency without comma)
  res = res.replace(/([\}\]])\s+([\{\[])/g, "$1, $2");
  // "string" whitespace "string" where second starts a new value without colon context?
  // Conservative: only inside arrays, "a" "b" -> "a", "b"
  // We apply only when it doesn't already contain , or : between them.
  res = res.replace(/("[^"\n]*")\s+("[^"\n]*"\s*[\,\]\}])/g, "$1, $2");
  return res;
}

function removeTrailingCommas(text: string): string {
  return text.replace(/,\s*([\]}])/g, "$1");
}

/** Close an unclosed string and balance unmatched { [. */
function balanceBrackets(text: string): string {
  let candidate = text;
  // Close unclosed string
  let inString = false;
  let escaped = false;
  for (let i = 0; i < candidate.length; i++) {
    const char = candidate[i];
    if (char === "\\" && !escaped) { escaped = true; continue; }
    if (char === '"' && !escaped) inString = !inString;
    escaped = false;
  }
  if (inString) candidate += '"';
  candidate = candidate.replace(/,\s*("[^"]*"\s*:\s*)?$/, "");
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = 0; i < candidate.length; i++) {
    const char = candidate[i];
    if (char === "\\" && !esc) { esc = true; continue; }
    if (char === '"' && !esc) inStr = !inStr;
    if (!inStr) {
      if (char === "{") stack.push("}");
      else if (char === "[") stack.push("]");
      else if (char === "}" || char === "]") {
        if (stack.length > 0 && stack[stack.length - 1] === char) stack.pop();
      }
    }
    esc = false;
  }
  while (stack.length > 0) candidate += stack.pop();
  return candidate.replace(/,\s*([\]}])/g, "$1");
}

/** Full syntax-level repair pipeline (no structural normalization). */
function repairJsonSyntax(text: string): string {
  let r = text;
  r = normalizeSmartQuotes(r);
  r = stripCommentsOutsideStrings(r);
  r = quoteUnquotedKeys(r);
  r = escapeLiteralControls(r);
  r = escapeInnerQuotes(r);
  r = insertMissingCommas(r);
  r = removeTrailingCommas(r);
  return r;
}

export const MAX_REPAIR_JSON_CHARS = 2_000_000;

function safeJsonReviver(key: string, value: unknown): unknown {
  if (key === "__proto__" || key === "constructor" || key === "prototype") {
    return undefined;
  }
  return value;
}

/**
 * Tries to parse JSON with fallback for common syntax mistakes
 * (trailing commas, markdown fences, smart quotes, comments,
 * unescaped inner quotes, missing commas, truncated output).
 */
export function tolerantJsonParse(rawText: string): any {
  if (typeof rawText === "string" && rawText.length > MAX_REPAIR_JSON_CHARS) {
    throw new Error(`JSON troppo grande (${rawText.length} caratteri, limite ${MAX_REPAIR_JSON_CHARS}).`);
  }
  const cleaned = cleanRawJsonText(rawText);
  const errors: any[] = [];
  const tryParse = (candidate: string) => JSON.parse(candidate, safeJsonReviver);

  // 1. Direct parse
  try {
    return tryParse(cleaned);
  } catch (e) { errors.push(e); }

  // 2. Trailing commas only (fast path, preserves original behaviour)
  try {
    return tryParse(removeTrailingCommas(cleaned));
  } catch (e) { errors.push(e); }

  // 3. Extract outermost JSON when prose surrounds it
  const extracted = extractOutermostJson(cleaned);
  if (extracted !== cleaned) {
    try {
      return tryParse(extracted);
    } catch (e) { errors.push(e); }
    try {
      return tryParse(removeTrailingCommas(extracted));
    } catch (e) { errors.push(e); }
  }

  // 4. Full syntax repair (smart quotes, comments, inner quotes, missing commas...)
  try {
    return tryParse(repairJsonSyntax(cleaned));
  } catch (e) { errors.push(e); }

  if (extracted !== cleaned) {
    try {
      return tryParse(repairJsonSyntax(extracted));
    } catch (e) { errors.push(e); }
  }

  // 5. Balance truncated output (first directly on cleaned syntax, then with full repair)
  try {
    return tryParse(balanceBrackets(cleaned));
  } catch (e) { errors.push(e); }

  try {
    return tryParse(balanceBrackets(repairJsonSyntax(cleaned)));
  } catch (e) { errors.push(e); }

  // 6. Prune to last complete object `},` and close (truncated arrays)
  try {
    const lastObjectEnd = cleaned.lastIndexOf("},");
    if (lastObjectEnd !== -1) {
      const prefix = cleaned.substring(0, lastObjectEnd + 1);
      try {
        return tryParse(balanceBrackets(prefix));
      } catch {}
      return tryParse(balanceBrackets(repairJsonSyntax(prefix)));
    }
  } catch (e) { errors.push(e); }

  const initialErr: any = errors[0];
  const enriched = new Error(describeJsonError(initialErr?.message || String(initialErr), cleaned));
  // Preserve original position info for callers that parse it
  (enriched as any).cause = initialErr;
  throw enriched;
}

/**
 * Resolves a raw MC correct-answer indicator to a 0-based option index.
 * Checks exact option text BEFORE single-letter A..Z shorthand so exams with
 * single-letter options (e.g. ["C", "O", "H", "N"] and correctAnswer: "C")
 * match option 0 ("C") rather than index 2 ("H").
 */
function resolveMcCorrectIndex(
  rawCorrect: unknown,
  optionsArray: string[]
): { index: number; resolved: boolean; convertedFromOneBased?: boolean } {
  const len = optionsArray.length;
  if (typeof rawCorrect === "number" && Number.isInteger(rawCorrect)) {
    if (rawCorrect >= 0 && (len === 0 || rawCorrect < len)) {
      return { index: rawCorrect, resolved: true };
    }
    if (len > 0 && rawCorrect === len) {
      return { index: rawCorrect - 1, resolved: true, convertedFromOneBased: true };
    }
    return { index: 0, resolved: false };
  }
  if (typeof rawCorrect === "string" && rawCorrect.trim() !== "") {
    const trimmed = rawCorrect.trim();
    if (len > 0) {
      const exactIdx = optionsArray.findIndex(
        (opt) => opt.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (exactIdx >= 0) {
        return { index: exactIdx, resolved: true };
      }
    }
    if (/^[A-Z]$/i.test(trimmed)) {
      const letterIdx = trimmed.toUpperCase().charCodeAt(0) - 65;
      if (len === 0 || letterIdx < len) {
        return { index: letterIdx, resolved: true };
      }
    }
    if (/^\d+$/.test(trimmed)) {
      const num = parseInt(trimmed, 10);
      if (num >= 0 && (len === 0 || num < len)) {
        return { index: num, resolved: true };
      }
      if (len > 0 && num === len) {
        return { index: num - 1, resolved: true, convertedFromOneBased: true };
      }
    }
    return { index: 0, resolved: false };
  }
  if (typeof rawCorrect === "boolean") {
    const isTrueFalseOpts =
      len === 2 &&
      /^(vero|true|s[iì])$/i.test(optionsArray[0].trim()) &&
      /^(falso|false|no)$/i.test(optionsArray[1].trim());
    if (isTrueFalseOpts) {
      return { index: rawCorrect ? 0 : 1, resolved: true };
    }
    return { index: 0, resolved: false };
  }
  return { index: 0, resolved: false };
}

function extractRawFibAnswerString(fib: any): string {
  if (!fib || typeof fib !== "object") return "";
  const candidates = [fib.answer, fib.expected, fib.solution, fib.correctAnswer, fib.risposta, fib.soluzione];
  for (const raw of candidates) {
    if (Array.isArray(raw)) {
      const joined = raw.map((x) => String(x ?? "").trim()).filter(Boolean).join(" | ");
      if (joined) return joined;
    } else if (raw !== undefined && raw !== null) {
      const text = String(raw).trim();
      if (text) return text;
    }
  }
  return "";
}

/**
 * Sanitizes a single fill-in-the-blank item in place:
 * normalizes answer alias keys (`expected`/`solution`/`correctAnswer`/`risposta`/`soluzione`),
 * converts "[answer]" or embedded answer words into "________" while preserving
 * the omitted solution in `fib.answer`. Supports multi-alternative answers separated by |, ; or /.
 * Returns true if the item was modified.
 */
export function sanitizeFibQuestion(fib: any): boolean {
  if (!fib || typeof fib !== "object" || typeof fib.sentence !== "string") return false;
  let changed = false;

  if (!fib.answer || (typeof fib.answer === "string" && !fib.answer.trim()) || Array.isArray(fib.answer)) {
    const normalizedAns = extractRawFibAnswerString(fib);
    if (normalizedAns) {
      fib.answer = normalizedAns;
      changed = true;
    }
  }
  for (const aliasKey of ["expected", "solution", "correctAnswer", "risposta", "soluzione"]) {
    if (aliasKey in fib) {
      delete fib[aliasKey];
      changed = true;
    }
  }

  if (/\[([^\]]+)\]/.test(fib.sentence)) {
    const match = fib.sentence.match(/\[([^\]]+)\]/);
    if (match && (!fib.answer || !String(fib.answer).trim()) && match[1] !== "..." && !match[1].startsWith("_")) {
      fib.answer = match[1].trim();
    }
    fib.sentence = fib.sentence.replace(/\[([^\]]+)\]/g, "________");
    changed = true;
  } else if (fib.answer && typeof fib.answer === "string" && !/_{2,}/.test(fib.sentence)) {
    const candidates = fib.answer
      .split(/[|;\/,]/)
      .map((s: string) => s.trim())
      .filter(Boolean)
      .sort((a: string, b: string) => b.length - a.length);

    for (const candidate of candidates) {
      const ansEsc = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!ansEsc) continue;
      const re = new RegExp(`\\b${ansEsc}\\b`, "i");
      if (re.test(fib.sentence)) {
        fib.sentence = fib.sentence.replace(re, "________");
        changed = true;
        break;
      }
    }
  }

  return changed;
}

/**
 * Normalizes Quiz/Workbook structural edge cases in place and returns the exam object:
 * - Quiz (no sections) with root `reflectionQuestions` migrates them into `openEnded`
 * - Workbook (sections) with root `openEnded` migrates them into last section's `reflectionQuestions`
 * - Workbook fill-in-the-blank items have `[word]` converted cleanly to `________`
 * Preserves `weight` (when custom) and `criteria`.
 */
export function normalizeExamStructure<T = any>(examObj: T): T {
  if (!examObj || typeof examObj !== "object" || Array.isArray(examObj)) return examObj;
  const obj = examObj as any;

  if (Array.isArray(obj.fillInTheBlank)) {
    for (const fib of obj.fillInTheBlank) {
      sanitizeFibQuestion(fib);
    }
  }

  if (Array.isArray(obj.sections)) {
    for (const sec of obj.sections) {
      if (sec && Array.isArray(sec.fillInTheBlank)) {
        for (const fib of sec.fillInTheBlank) {
          sanitizeFibQuestion(fib);
        }
      }
    }

    if (obj.sections.length > 0 && Array.isArray(obj.openEnded) && obj.openEnded.length > 0) {
      const lastSec = obj.sections[obj.sections.length - 1];
      if (lastSec) {
        if (!Array.isArray(lastSec.reflectionQuestions)) lastSec.reflectionQuestions = [];
        for (const oe of obj.openEnded) {
          if (!oe) continue;
          if (!lastSec.reflectionQuestions.some((rq: any) => (oe.id && rq.id === oe.id) || (oe.question && rq.question === oe.question))) {
            const w = Number(oe.weight ?? oe.peso);
            lastSec.reflectionQuestions.push({
              id: oe.id || `ref_${lastSec.reflectionQuestions.length + 1}`,
              question: oe.question,
              ...(oe.criteria || oe.criteri ? { criteria: oe.criteria || oe.criteri } : {}),
              ...(Number.isFinite(w) && w > 0 && w !== 1 ? { weight: w } : {}),
            });
          }
        }
        delete obj.openEnded;
      }
    }
  } else if (Array.isArray(obj.reflectionQuestions) && obj.reflectionQuestions.length > 0) {
    if (!Array.isArray(obj.openEnded)) obj.openEnded = [];
    for (const rq of obj.reflectionQuestions) {
      if (!rq) continue;
      if (!obj.openEnded.some((oe: any) => (rq.id && oe.id === rq.id) || (rq.question && oe.question === rq.question))) {
        const w = Number(rq.weight ?? rq.peso);
        obj.openEnded.push({
          id: rq.id || `q_ref_${obj.openEnded.length + 1}`,
          question: rq.question,
          ...(rq.criteria || rq.criteri ? { criteria: rq.criteria || rq.criteri } : {}),
          ...(Number.isFinite(w) && w > 0 && w !== 1 ? { weight: w } : {}),
        });
      }
    }
    delete obj.reflectionQuestions;
  }

  // Deterministic unique IDs per category across root + sections so strip/restore,
  // randomization, and student answer keying never drop or overwrite items.
  const ensureListIdsAndKeys = (
    list: any[] | undefined,
    seen: Set<string>,
    fallbackPrefix: string,
    isMc = false
  ) => {
    if (!Array.isArray(list)) return;
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const origId = String(item.id ?? "").trim();
      let candidate = origId || `${fallbackPrefix}_${idx + 1}`;
      if (seen.has(candidate)) {
        let suffix = 2;
        while (seen.has(`${candidate}__${suffix}`)) {
          suffix++;
        }
        candidate = `${candidate}__${suffix}`;
      }
      seen.add(candidate);
      item.id = candidate;
      if (
        origId &&
        candidate !== origId &&
        obj.images &&
        typeof obj.images === "object" &&
        obj.images[origId] &&
        !obj.images[candidate]
      ) {
        obj.images[candidate] = obj.images[origId];
      }

      if (isMc) {
        const opts = Array.isArray(item.options) ? item.options.map((o: any) => String(o ?? "")) : [];
        const rawKey =
          item.correctIndex ??
          item.correctAnswer ??
          item.answer ??
          item.solution ??
          item.correctOption;
        if (rawKey !== undefined && rawKey !== null) {
          const resolved = resolveMcCorrectIndex(rawKey, opts);
          if (resolved.resolved) {
            item.correctIndex = resolved.index;
          }
        }
      }
    });
  };

  const seenMc = new Set<string>();
  const seenFib = new Set<string>();
  const seenOe = new Set<string>();
  const seenRq = new Set<string>();

  ensureListIdsAndKeys(obj.multipleChoice, seenMc, "mc", true);
  ensureListIdsAndKeys(obj.fillInTheBlank, seenFib, "fib", false);
  ensureListIdsAndKeys(obj.openEnded, seenOe, "oe", false);
  ensureListIdsAndKeys(obj.reflectionQuestions, seenRq, "rq", false);

  if (Array.isArray(obj.sections)) {
    obj.sections.forEach((sec: any, sIdx: number) => {
      if (!sec || typeof sec !== "object") return;
      ensureListIdsAndKeys(sec.multipleChoice, seenMc, `sec${sIdx + 1}_mc`, true);
      ensureListIdsAndKeys(sec.fillInTheBlank, seenFib, `sec${sIdx + 1}_fib`, false);
      ensureListIdsAndKeys(sec.openEnded, seenOe, `sec${sIdx + 1}_oe`, false);
      ensureListIdsAndKeys(sec.reflectionQuestions, seenRq, `sec${sIdx + 1}_rq`, false);
    });
  }

  return examObj;
}

/**
 * Checks if raw text or object can be automatically normalized into Quiz or Workbook format
 */
export function canAutoCorrectStructure(text: string): boolean {
  if (!text || !text.trim()) return false;
  try {
    const data = tolerantJsonParse(text);
    if (!data) return false;

    // If it's an array
    if (Array.isArray(data) && data.length > 0) return true;

    // If it's an object
    if (typeof data === "object") {
      // Check for wrapped root keys
      if (data.exam || data.quiz || data.workbook || data.test || data.data || data.content || data.compito || data.verifica) {
        return true;
      }
      // Check for questions / domande / vero_falso / multipla
      if (
        data.questions ||
        data.domande ||
        data.quesiti ||
        data.items ||
        data.sceltaMultipla ||
        data.scelteMultiple ||
        data.domandeAperte ||
        data.aperte ||
        data.crocette ||
        data.multipla ||
        data.scelta_multipla ||
        data.veroFalso ||
        data.vero_falso ||
        data.trueFalse ||
        data.true_false ||
        data.sezioni ||
        data.capitoli ||
        data.parts
      ) {
        return true;
      }
      // If it already has multipleChoice or openEnded or sections, but lacks title or some IDs
      if (data.multipleChoice || data.openEnded || data.sections) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Automatically inspects, repairs, and converts non-standard exam JSON
 * into the standardized QuizExam or WorkbookExam schema required by the app.
 */
export function autoCorrectExamJSON(rawText: string, defaultSubject = ""): ExamCorrectionResult {
  const changes: string[] = [];
  let parsed: any = null;

  try {
    parsed = tolerantJsonParse(rawText);
  } catch (err: any) {
    return {
      success: false,
      correctedJson: "",
      correctedObj: null,
      detectedType: "Quiz",
      title: "",
      changes: [],
      summaryNotice: `Impossibile correggere automaticamente: sintassi JSON non valida (${err.message}). Controlla parentesi o apici mancanti.`,
      originalError: err.message,
    };
  }

  if (!parsed || (typeof parsed !== "object" && !Array.isArray(parsed))) {
    return {
      success: false,
      correctedJson: "",
      correctedObj: null,
      detectedType: "Quiz",
      title: "",
      changes: [],
      summaryNotice: "La struttura fornita non rappresenta un oggetto o un elenco JSON valido.",
    };
  }

  // 1. Unwrap nested containers if present (e.g. { exam: { ... } } or { data: [ ... ] })
  if (!Array.isArray(parsed) && typeof parsed === "object") {
    const unwrapKeys = ["exam", "quiz", "workbook", "test", "data", "content", "compito", "verifica"];
    for (const key of unwrapKeys) {
      if (parsed[key] && (typeof parsed[key] === "object" || Array.isArray(parsed[key]))) {
        changes.push(`Estratto contenuto principale dal nodo contenitore '${key}'.`);
        parsed = parsed[key];
        break;
      }
    }
  }

  // Determine if Workbook or Quiz (sectioned Google Forms Quizzes have sections[]
  // with openEnded/multipleChoice/description and NO Workbook markers like sintesi/fillInTheBlank/reflectionQuestions)
  const rawCandidateSections =
    !Array.isArray(parsed) && parsed && typeof parsed === "object"
      ? parsed.sections || parsed.sezioni || parsed.capitoli || parsed.parts
      : null;
  const hasWorkbookRootSignals =
    !Array.isArray(parsed) &&
    parsed &&
    typeof parsed === "object" &&
    (parsed.fillInTheBlank !== undefined || parsed.reflectionQuestions !== undefined);
  const hasWorkbookSectionSignals =
    Array.isArray(rawCandidateSections) &&
    rawCandidateSections.some(
      (s: any) =>
        s &&
        typeof s === "object" &&
        (s.sintesi !== undefined ||
          s.summary !== undefined ||
          s.fillInTheBlank !== undefined ||
          s.completamento !== undefined ||
          s.cloze !== undefined ||
          s.frasi !== undefined ||
          s.reflectionQuestions !== undefined ||
          s.riflessione !== undefined ||
          s.domandeRiflessione !== undefined ||
          s.glossary !== undefined ||
          s.glossario !== undefined ||
          s.checklist !== undefined)
    );
  const hasQuizSectionSignals =
    Array.isArray(rawCandidateSections) &&
    rawCandidateSections.some(
      (s: any) =>
        s &&
        typeof s === "object" &&
        (Array.isArray(s.openEnded) ||
          Array.isArray(s.domandeAperte) ||
          Array.isArray(s.multipleChoice) ||
          Array.isArray(s.sceltaMultipla) ||
          typeof s.description === "string")
    );
  const isSectionedQuiz =
    Array.isArray(rawCandidateSections) &&
    rawCandidateSections.length > 0 &&
    !hasWorkbookRootSignals &&
    !hasWorkbookSectionSignals &&
    (hasQuizSectionSignals || parsed?.preserveOrder === true);
  const isWorkbookDetected =
    (!Array.isArray(parsed) && Boolean(rawCandidateSections) && !isSectionedQuiz) ||
    (Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed[0] &&
      (parsed[0].sintesi || parsed[0].fillInTheBlank || parsed[0].completamento || parsed[0].reflectionQuestions));

  // --- REPAIR WORKBOOK ---
  if (isWorkbookDetected) {
    const title =
      (typeof parsed === "object" && !Array.isArray(parsed) && (parsed.title || parsed.titolo || parsed.materia || parsed.nome)) ||
      defaultSubject ||
      "Workbook di Apprendimento";

    if (!Array.isArray(parsed) && !parsed.title && title) {
      changes.push(`Assegnato titolo al Workbook: '${title}'.`);
    }

    const rawSections = Array.isArray(parsed)
      ? parsed
      : parsed.sections || parsed.sezioni || parsed.capitoli || parsed.parts || [];

    const correctedSections: any[] = [];
    const wbMissingKeyWarnings: string[] = [];

    rawSections.forEach((sec: any, sIdx: number) => {
      const secTitle = sec.title || sec.titolo || sec.nome || `Sezione ${sIdx + 1}`;
      const secSintesi = sec.sintesi || sec.summary || sec.testo || sec.descrizione || "";

      // Fill in the blank
      const rawFib = sec.fillInTheBlank || sec.completamento || sec.cloze || sec.frasi || [];
      const correctedFib = Array.isArray(rawFib)
        ? rawFib.map((item: any, fIdx: number) => {
            const fibObj = {
              id: item?.id !== undefined && item?.id !== null && String(item.id).trim() !== "" ? item.id : `fib_${sIdx + 1}_${fIdx + 1}`,
              sentence: String(item.sentence || item.frase || item.testo || item.prompt || ""),
              answer: extractRawFibAnswerString(item),
              ...preservedDidacticFields(item),
            };
            sanitizeFibQuestion(fibObj);
            return fibObj;
          })
        : [];

      // Reflection questions
      const rawRef = sec.reflectionQuestions || sec.riflessione || sec.domandeRiflessione || sec.domande || sec.domandeAperte || [];
      const correctedRef = Array.isArray(rawRef)
        ? rawRef.map((item: any, rIdx: number) => ({
            id: typeof item === "object" && item?.id !== undefined && item?.id !== null && String(item.id).trim() !== "" ? item.id : `ref_${sIdx + 1}_${rIdx + 1}`,
            question: typeof item === "string" ? item : (item.question || item.domanda || item.testo || item.prompt || ""),
            ...preservedDidacticFields(item),
          }))
        : [];

      // Multiple choice questions in section (crocette)
      const rawSecMc = sec.multipleChoice || sec.crocette || sec.sceltaMultipla || [];
      const correctedSecMc = Array.isArray(rawSecMc)
        ? rawSecMc.map((item: any, mIdx: number) => {
            const opts = Array.isArray(item.options || item.opzioni)
              ? (item.options || item.opzioni).map((o: any) => String(o || ""))
              : [];
            const rawCorrectVal =
              item.correctIndex ??
              item.rispostaCorretta ??
              item.indiceCorretta ??
              item.correctAnswer ??
              item.answer ??
              item.solution ??
              item.correctOption ??
              item.corretta ??
              item.correct ??
              item.esatta ??
              item.soluzione ??
              item.isCorrect;
            const resolvedMc = resolveMcCorrectIndex(rawCorrectVal, opts);
            const cIdx = resolvedMc.resolved ? resolvedMc.index : 0;
            const qLabel = String(item.question || item.domanda || `Domanda ${mIdx + 1}`);
            if (!resolvedMc.resolved) {
              wbMissingKeyWarnings.push(
                `Sezione "${secTitle}", domanda "${qLabel.slice(0, 45)}": chiave corretta mancante o non valida, impostata temporaneamente su opzione A (indice 0).`
              );
            }
            return {
              id: item?.id !== undefined && item?.id !== null && String(item.id).trim() !== "" ? item.id : `q_mc_${sIdx + 1}_${mIdx + 1}`,
              question: qLabel,
              options: opts.length > 0 ? opts : ["Opzione A", "Opzione B", "Opzione C", "Opzione D"],
              correctIndex: cIdx,
              ...preservedDidacticFields(item),
            };
          })
        : [];

      correctedSections.push({
        title: secTitle,
        sintesi: secSintesi,
        fillInTheBlank: correctedFib,
        multipleChoice: correctedSecMc.length > 0 ? correctedSecMc : undefined,
        reflectionQuestions: correctedRef,
        glossary: Array.isArray(sec.glossary || sec.glossario) ? (sec.glossary || sec.glossario) : undefined,
        checklist: Array.isArray(sec.checklist) ? sec.checklist : undefined,
      });
    });

    const normalizedRootMc = Array.isArray(parsed.multipleChoice)
      ? parsed.multipleChoice.map((item: any, mIdx: number) => {
          const opts = Array.isArray(item?.options || item?.opzioni)
            ? (item.options || item.opzioni).map((o: any) => String(o || ""))
            : [];
          const rawCorrectVal =
            item?.correctIndex ??
            item?.rispostaCorretta ??
            item?.indiceCorretta ??
            item?.correctAnswer ??
            item?.answer ??
            item?.solution ??
            item?.correctOption ??
            item?.corretta ??
            item?.correct ??
            item?.esatta ??
            item?.soluzione ??
            item?.isCorrect;
          const resolvedMc = resolveMcCorrectIndex(rawCorrectVal, opts);
          const qLabel = String(item?.question || item?.domanda || `Domanda ${mIdx + 1}`);
          if (!resolvedMc.resolved) {
            wbMissingKeyWarnings.push(
              `Domanda radice "${qLabel.slice(0, 45)}": chiave corretta mancante o non valida, impostata temporaneamente su opzione A (indice 0).`
            );
          }
          return {
            id: item?.id !== undefined && item?.id !== null && String(item.id).trim() !== "" ? item.id : `q_mc_root_${mIdx + 1}`,
            question: qLabel,
            options: opts.length > 0 ? opts : ["Opzione A", "Opzione B", "Opzione C", "Opzione D"],
            correctIndex: resolvedMc.resolved ? resolvedMc.index : 0,
            ...preservedDidacticFields(item),
          };
        })
      : undefined;

    const normalizedRootFib = Array.isArray(parsed.fillInTheBlank)
      ? parsed.fillInTheBlank.map((item: any, fIdx: number) => {
          const fibObj = {
            id: item?.id !== undefined && item?.id !== null && String(item.id).trim() !== "" ? item.id : `fib_root_${fIdx + 1}`,
            sentence: String(item?.sentence || item?.frase || item?.testo || item?.prompt || ""),
            answer: extractRawFibAnswerString(item),
            ...preservedDidacticFields(item),
          };
          sanitizeFibQuestion(fibObj);
          return fibObj;
        })
      : undefined;

    changes.push(`Riorganizzate ${correctedSections.length} sezioni didattiche con 'sintesi', 'fillInTheBlank', 'multipleChoice' e 'reflectionQuestions'.`);
    if (wbMissingKeyWarnings.length > 0) {
      changes.push(...wbMissingKeyWarnings.map((w) => `⚠️ ${w}`));
    }

    const sanitizedImages = sanitizeImagesMap(parsed.images);
    const finalWorkbook: WorkbookExam = {
      title,
      sections: correctedSections,
      answerKey: parsed.answerKey || parsed.criteri || undefined,
      ...(normalizedRootMc && normalizedRootMc.length > 0 ? { multipleChoice: normalizedRootMc } : {}),
      ...(normalizedRootFib && normalizedRootFib.length > 0 ? { fillInTheBlank: normalizedRootFib } : {}),
      ...(parsed.reflectionQuestions && Array.isArray(parsed.reflectionQuestions) ? { reflectionQuestions: parsed.reflectionQuestions } : {}),
      ...(sanitizedImages ? { images: sanitizedImages } : {}),
    };
    normalizeExamStructure(finalWorkbook);

    const formattedJson = JSON.stringify(finalWorkbook, null, 2);
    const wbWarningSuffix =
      wbMissingKeyWarnings.length > 0
        ? ` ⚠️ Attenzione: ${wbMissingKeyWarnings.length} domanda/e a scelta multipla prive di chiave corretta sono state impostate temporaneamente su opzione A (indice 0): verifica le risposte corrette prima di attivare la sessione.`
        : "";
    return {
      success: true,
      correctedJson: formattedJson,
      correctedObj: finalWorkbook,
      detectedType: "Workbook",
      title,
      changes,
      ...(wbMissingKeyWarnings.length > 0
        ? { warnings: wbMissingKeyWarnings, missingAnswerKeysCount: wbMissingKeyWarnings.length }
        : {}),
      summaryNotice: `Struttura Workbook corretta automaticamente con successo! Riorganizzate ${correctedSections.length} sezioni conformi al modello standard.${wbWarningSuffix}`,
    };
  }

  // --- REPAIR QUIZ ---
  let title =
    (typeof parsed === "object" && !Array.isArray(parsed) && (parsed.title || parsed.titolo || parsed.materia || parsed.nome || parsed.name)) ||
    defaultSubject;

  if (!title && Array.isArray(parsed) && parsed.length > 0) {
    const itemWithSubject = parsed.find((it: any) => it?.argomento || it?.materia || it?.tema || it?.titolo || it?.title);
    if (itemWithSubject) {
      title = itemWithSubject.argomento || itemWithSubject.materia || itemWithSubject.tema || itemWithSubject.titolo || itemWithSubject.title;
    }
  }

  if (!title) {
    title = "Verifica di Apprendimento";
  }

  if (!Array.isArray(parsed) && !parsed.title && title) {
    changes.push(`Assegnato titolo al Quiz: '${title}'.`);
  }

  const mcList: any[] = [];
  const openList: any[] = [];
  const quizMissingKeyWarnings: string[] = [];
  let vfCount = 0;
  let mcCount = 0;
  let openCount = 0;

  // Helper to normalize a single question
  const processQuestionItem = (q: any, index: number) => {
    if (!q) return;

    // Handle plain string as open question
    if (typeof q === "string") {
      openCount++;
      openList.push({
        id: `q_open_${openList.length + 1}`,
        question: q,
      });
      return;
    }

    const rawType = String(q.tipo || q.type || q.categoria || q.category || "").toLowerCase().trim();

    // Check if explicitly or implicitly Vero/Falso
    const hasAffermazione = q.affermazione !== undefined && q.affermazione !== null;
    const isExplicitVf =
      rawType === "vero_falso" ||
      rawType === "vero-falso" ||
      rawType === "verofalso" ||
      rawType === "true_false" ||
      rawType === "true-false" ||
      rawType === "tf" ||
      rawType === "vf" ||
      rawType === "boolean" ||
      rawType === "vero/falso" ||
      rawType === "vero o falso";

    const isBooleanAnswer =
      typeof q.corretta === "boolean" ||
      typeof q.correct === "boolean" ||
      typeof q.isCorrect === "boolean" ||
      (typeof q.corretta === "string" && ["vero", "falso", "true", "false"].includes(q.corretta.toLowerCase().trim()));

    const isVeroFalso = isExplicitVf || (hasAffermazione && (!q.opzioni && !q.options)) || (isBooleanAnswer && (!q.opzioni && !q.options));

    // Extract statement / question text
    const rawStatement =
      q.affermazione ||
      q.statement ||
      q.question ||
      q.domanda ||
      q.quesito ||
      q.testo ||
      q.text ||
      q.prompt ||
      q.enunciato ||
      q.frase ||
      q.sentence ||
      `Domanda ${index + 1}`;

    let questionText = String(rawStatement).trim();

    const rawOptions = q.options || q.opzioni || q.scelte || q.answers || q.risposte || q.choices || q.alternative || q.distrattori;

    const isExplicitMc =
      rawType === "multiplechoice" ||
      rawType === "multiple_choice" ||
      rawType === "multipla" ||
      rawType === "scelta_multipla" ||
      rawType === "sceltamultipla" ||
      rawType === "scelta-multipla" ||
      rawType === "crocetta" ||
      rawType === "crocette" ||
      rawType === "mc" ||
      rawType === "mcq";

    const isExplicitOpen =
      rawType === "openended" ||
      rawType === "open_ended" ||
      rawType === "open" ||
      rawType === "aperta" ||
      rawType === "domanda_aperta" ||
      rawType === "domandaaperta" ||
      rawType === "risposta_aperta" ||
      rawType === "aperto";

    const explanation = q.spiegazione || q.explanation || q.commento || q.feedback || q.nota || undefined;

    // --- CASE 1: VERO / FALSO ---
    if (isVeroFalso) {
      vfCount++;
      // Format question clearly with Vero o Falso prefix if missing
      if (!/^(vero\s+o\s+falso|vero\/falso|v\/f|vf)[\s:]/i.test(questionText)) {
        questionText = `Vero o Falso: ${questionText}`;
      }

      let optionsArray: string[] = ["Vero", "Falso"];
      if (Array.isArray(rawOptions) && rawOptions.length >= 2) {
        optionsArray = rawOptions.map((opt: any) =>
          typeof opt === "object" && opt !== null ? (opt.text || opt.opzione || opt.label || JSON.stringify(opt)) : String(opt)
        );
      }

      // Determine correctIndex
      let correctIdx = 0;
      let hasResolvedKey = false;
      const rawCorrect = q.correctIndex ?? q.rispostaCorretta ?? q.correctAnswer ?? q.answer ?? q.solution ?? q.correctOption ?? q.corretta ?? q.correct ?? q.esatta ?? q.soluzione ?? q.isCorrect;

      if (rawCorrect === false || (typeof rawCorrect === "string" && ["falso", "false", "f", "no"].includes(rawCorrect.toLowerCase().trim()))) {
        const falseIdx = optionsArray.findIndex((o) => /^(falso|false|f|no)$/i.test(o.trim()));
        correctIdx = falseIdx >= 0 ? falseIdx : 1;
        hasResolvedKey = true;
      } else if (rawCorrect === true || (typeof rawCorrect === "string" && ["vero", "true", "v", "si", "sì"].includes(rawCorrect.toLowerCase().trim()))) {
        const trueIdx = optionsArray.findIndex((o) => /^(vero|true|v|s[iì])$/i.test(o.trim()));
        correctIdx = trueIdx >= 0 ? trueIdx : 0;
        hasResolvedKey = true;
      } else if (typeof rawCorrect === "number" && Number.isInteger(rawCorrect)) {
        if (rawCorrect >= 0 && rawCorrect < optionsArray.length) {
          correctIdx = rawCorrect;
          hasResolvedKey = true;
        } else if (rawCorrect === optionsArray.length && rawCorrect > 0) {
          correctIdx = rawCorrect - 1;
          hasResolvedKey = true;
        }
      } else if (typeof rawCorrect === "string" && rawCorrect.trim() !== "") {
        const matchIdx = optionsArray.findIndex((o) => o.trim().toLowerCase() === rawCorrect.trim().toLowerCase());
        if (matchIdx >= 0) {
          correctIdx = matchIdx;
          hasResolvedKey = true;
        }
      }

      if (!hasResolvedKey) {
        quizMissingKeyWarnings.push(
          `Domanda Vero/Falso "${questionText.slice(0, 45)}": chiave corretta mancante o non valida, impostata temporaneamente su "${optionsArray[0] || "Vero"}" (indice 0).`
        );
      }

      mcList.push({
        id: q.id !== undefined && q.id !== null && String(q.id).trim() !== "" ? q.id : `q_mc_${mcList.length + 1}`,
        question: questionText,
        options: optionsArray,
        correctIndex: correctIdx,
        ...(explanation ? { explanation } : {}),
        ...preservedDidacticFields(q),
      });
      return;
    }

    // --- CASE 2: MULTIPLE CHOICE ---
    if ((Array.isArray(rawOptions) && rawOptions.length >= 2) || isExplicitMc) {
      mcCount++;
      const optionsArray: string[] = Array.isArray(rawOptions)
        ? rawOptions.map((opt: any) =>
            typeof opt === "object" && opt !== null ? (opt.text || opt.opzione || opt.label || JSON.stringify(opt)) : String(opt)
          )
        : ["Vero", "Falso"];

      // Determine correctIndex (exact option text matched before A..Z shorthand)
      const rawCorrect = q.correctIndex ?? q.rispostaCorretta ?? q.correctAnswer ?? q.answer ?? q.solution ?? q.correctOption ?? q.corretta ?? q.correct ?? q.esatta ?? q.soluzione ?? q.isCorrect;
      const resolvedQuizMc = resolveMcCorrectIndex(rawCorrect, optionsArray);
      const correctIdx = resolvedQuizMc.resolved ? resolvedQuizMc.index : 0;
      const hasResolvedKey = resolvedQuizMc.resolved;
      if (resolvedQuizMc.convertedFromOneBased) {
        changes.push(`Convertito indice risposta 1-based (${rawCorrect}) in indice 0-based (${correctIdx}) per domanda '${questionText.slice(0, 30)}...'`);
      }

      if (!hasResolvedKey) {
        quizMissingKeyWarnings.push(
          `Domanda "${questionText.slice(0, 45)}": chiave corretta mancante o non valida, impostata temporaneamente su opzione A (indice 0).`
        );
      }

      mcList.push({
        id: q.id !== undefined && q.id !== null && String(q.id).trim() !== "" ? q.id : `q_mc_${mcList.length + 1}`,
        question: questionText,
        options: optionsArray,
        correctIndex: correctIdx,
        ...(explanation ? { explanation } : {}),
        ...preservedDidacticFields(q),
      });
      return;
    }

    // --- CASE 3: OPEN ENDED ---
    if (isExplicitOpen || !rawOptions || !Array.isArray(rawOptions) || rawOptions.length < 2) {
      openCount++;
      openList.push({
        id: q.id !== undefined && q.id !== null && String(q.id).trim() !== "" ? q.id : `q_open_${openList.length + 1}`,
        question: questionText,
        ...preservedDidacticFields(q),
      });
      return;
    }
  };

  // Case 1: Root is an Array of questions
  if (Array.isArray(parsed)) {
    parsed.forEach((item, idx) => processQuestionItem(item, idx));
    const breakdown = [];
    if (vfCount > 0) breakdown.push(`${vfCount} Vero/Falso`);
    if (mcCount > 0) breakdown.push(`${mcCount} a scelta multipla`);
    if (openCount > 0) breakdown.push(`${openCount} aperte`);
    changes.push(`Rilevato array principale: estratte ${mcList.length} domande chiuse (${breakdown.join(", ") || "nessuna"}) e ${openList.length} aperte.`);
  } else {
    // Case 2: Object with generic questions array
    const genericList =
      parsed.questions ||
      parsed.domande ||
      parsed.quesiti ||
      parsed.items ||
      parsed.test ||
      parsed.elenco ||
      parsed.elencoDomande;

    if (Array.isArray(genericList)) {
      genericList.forEach((item, idx) => processQuestionItem(item, idx));
      changes.push(`Riorganizzata lista 'domande' in ${mcList.length} chiuse (${vfCount} Vero/Falso, ${mcCount} Scelta Multipla) e ${openList.length} aperte.`);
    }

    // Case 3: Object with multipleChoice / sceltaMultipla / multipla
    const rawMc = parsed.multipleChoice || parsed.sceltaMultipla || parsed.scelteMultiple || parsed.crocette || parsed.mcq || parsed.multipla || parsed.scelta_multipla;
    if (Array.isArray(rawMc)) {
      rawMc.forEach((item, idx) => processQuestionItem({ ...item, type: "multipleChoice" }, idx));
      if (!genericList) {
        changes.push(`Normalizzato elenco 'multipleChoice' (${mcList.length} quesiti).`);
      }
    }

    // Case 3b: Object with veroFalso / vero_falso / trueFalse
    const rawVf = parsed.veroFalso || parsed.vero_falso || parsed.trueFalse || parsed.true_false;
    if (Array.isArray(rawVf)) {
      rawVf.forEach((item, idx) => processQuestionItem({ ...item, tipo: "vero_falso" }, idx));
      changes.push(`Normalizzato elenco 'veroFalso' (${vfCount} quesiti).`);
    }

    // Case 4: Object with openEnded / domandeAperte / aperte / reflectionQuestions
    const rawOpen = parsed.openEnded || parsed.domandeAperte || parsed.aperte || parsed.quesitiAperti || parsed.reflectionQuestions || parsed.domandeRiflessione || parsed.riflessione;
    if (Array.isArray(rawOpen)) {
      rawOpen.forEach((item, idx) => processQuestionItem({ ...item, type: "openEnded" }, idx));
      if (!genericList) {
        changes.push(`Normalizzato elenco 'openEnded' (${openList.length} quesiti).`);
      }
    }
  }

  // Case 5: Sectioned Quiz (e.g., imported Google Form with multiple pages/sections)
  let normalizedQuizSections: any[] | undefined;
  let totalSectionMcCount = 0;
  let totalSectionOpenCount = 0;
  if (isSectionedQuiz && Array.isArray(rawCandidateSections)) {
    normalizedQuizSections = [];
    rawCandidateSections.forEach((sec: any, sIdx: number) => {
      if (!sec || typeof sec !== "object") return;
      const beforeMcLen = mcList.length;
      const beforeOpenLen = openList.length;

      const secMc = sec.multipleChoice || sec.sceltaMultipla || sec.crocette;
      if (Array.isArray(secMc)) {
        secMc.forEach((item: any, idx: number) => processQuestionItem({ ...item, type: "multipleChoice" }, idx));
      }
      const secOpen = sec.openEnded || sec.domandeAperte || sec.aperte;
      if (Array.isArray(secOpen)) {
        secOpen.forEach((item: any, idx: number) => processQuestionItem({ ...item, type: "openEnded" }, idx));
      }

      const sectionMcItems = mcList.splice(beforeMcLen);
      const sectionOpenItems = openList.splice(beforeOpenLen);
      totalSectionMcCount += sectionMcItems.length;
      totalSectionOpenCount += sectionOpenItems.length;

      const secTitle = String(sec.title || sec.titolo || sec.nome || `Sezione ${sIdx + 1}`).trim();
      const secDesc = typeof sec.description === "string" && sec.description.trim() ? sec.description.trim() : undefined;
      normalizedQuizSections!.push({
        ...(typeof sec.id === "string" && sec.id.trim() ? { id: sec.id.trim() } : { id: `sec_${sIdx + 1}` }),
        title: secTitle,
        ...(secDesc ? { description: secDesc } : {}),
        ...(sectionMcItems.length > 0 ? { multipleChoice: sectionMcItems } : {}),
        ...(sectionOpenItems.length > 0 ? { openEnded: sectionOpenItems } : {}),
      });
    });
    if (normalizedQuizSections.length > 0) {
      changes.push(`Preservate ${normalizedQuizSections.length} sezioni del Quiz/Modulo con tutti i campi interattivi.`);
    }
  }

  const totalQuizMc = mcList.length + totalSectionMcCount;
  const totalQuizOpen = openList.length + totalSectionOpenCount;

  // If nothing was extracted, check if object keys themselves represent questions
  if (totalQuizMc === 0 && totalQuizOpen === 0) {
    return {
      success: false,
      correctedJson: "",
      correctedObj: null,
      detectedType: "Quiz",
      title,
      changes: [],
      summaryNotice: "Non è stato possibile identificare domande a risposta chiusa o aperta nella struttura fornita.",
    };
  }

  changes.push("Assegnati identificatori 'id' e normalizzate le chiavi in formato standard conforme ('question', 'options', 'correctIndex').");
  if (quizMissingKeyWarnings.length > 0) {
    changes.push(...quizMissingKeyWarnings.map((w) => `⚠️ ${w}`));
  }

  const sanitizedQuizImages = sanitizeImagesMap(parsed?.images);
  const quizDescription =
    !Array.isArray(parsed) && typeof parsed?.description === "string" && parsed.description.trim()
      ? parsed.description.trim()
      : undefined;
  const finalQuiz: QuizExam = {
    title,
    ...(quizDescription ? { description: quizDescription } : {}),
    ...(!Array.isArray(parsed) && parsed?.preserveOrder === true ? { preserveOrder: true } : {}),
    ...(mcList.length > 0 ? { multipleChoice: mcList } : {}),
    ...(openList.length > 0 ? { openEnded: openList } : {}),
    ...(normalizedQuizSections && normalizedQuizSections.length > 0 ? { sections: normalizedQuizSections } : {}),
    ...(sanitizedQuizImages ? { images: sanitizedQuizImages } : {}),
  };
  normalizeExamStructure(finalQuiz);

  const formattedJson = JSON.stringify(finalQuiz, null, 2);

  const breakdownParts = [];
  if (vfCount > 0) breakdownParts.push(`${vfCount} Vero/Falso`);
  if (mcCount > 0) breakdownParts.push(`${mcCount} Scelta Multipla`);
  const mcDesc = breakdownParts.length > 0 ? breakdownParts.join(" e ") : `${totalQuizMc} domande a scelta multipla`;
  const quizWarningSuffix =
    quizMissingKeyWarnings.length > 0
      ? ` ⚠️ Attenzione: ${quizMissingKeyWarnings.length} domanda/e prive di chiave corretta sono state impostate temporaneamente su opzione A (indice 0): verifica le risposte corrette prima di attivare la sessione.`
      : "";
  const sectionSuffix =
    normalizedQuizSections && normalizedQuizSections.length > 0
      ? ` suddivise in ${normalizedQuizSections.length} sezioni`
      : "";

  return {
    success: true,
    correctedJson: formattedJson,
    correctedObj: finalQuiz,
    detectedType: "Quiz",
    title,
    changes,
    ...(quizMissingKeyWarnings.length > 0
      ? { warnings: quizMissingKeyWarnings, missingAnswerKeysCount: quizMissingKeyWarnings.length }
      : {}),
    summaryNotice: `Struttura Quiz corretta automaticamente! Configurate ${totalQuizMc} domande a risposta chiusa (${mcDesc}) e ${totalQuizOpen} domande a risposta aperta/strutturata${sectionSuffix}.${quizWarningSuffix}`,
  };
}
