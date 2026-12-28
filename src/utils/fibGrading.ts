/**
 * Leaf module for teacher-like fill-in-the-blank (FIB / cloze) normalization,
 * Italian morphological/synonym matching, answer extraction, and sentence splitting.
 * Extracted from src/utils.ts for clean modular decoupling.
 */

// Normalizes a fill-in-the-blank answer the way a human teacher reads it:
// case, accents, punctuation, curly quotes (iOS/Android) and leading articles don't change the meaning.
export function normalizeFibAnswer(raw: unknown): string {
  const unpacked = Array.isArray(raw) ? raw[0] : raw;
  let s = (unpacked === null || unpacked === undefined ? "" : String(unpacked)).toLowerCase().trim();
  if (!s) return "";

  // Normalize all typographic/curly quotes and apostrophes to standard ASCII apostrophe:
  // U+2018 (‘), U+2019 (’), U+201B (‛), U+2032 (′), U+00B4 (´), U+0060 (`)
  s = s.replace(/[\u2018\u2019\u201B\u2032\u00B4\`]/g, "'");

  // Italian contractions/elisions: "l'acqua" -> "acqua", "un'amica" -> "amica", "d'inverno" -> "inverno", "nell'aria" -> "aria"
  s = s.replace(/^(?:l|un|d|dell|all|dall|nell|sull)'/i, "").replace(/\b(?:l|un|d|dell|all|dall|nell|sull)'/gi, " ");

  // Strip accents/diacritics: "città" -> "citta", "perché" -> "perche"
  s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // Remove punctuation but keep letters, digits and spaces
  s = s.replace(/[^a-z0-9à-ÿ\s]/gi, " ");

  // Collapse whitespace
  s = s.replace(/\s+/g, " ").trim();

  // Drop a single leading article or isolated elision residue: "il mitocondrio" -> "mitocondrio", "l acqua" -> "acqua"
  s = s.replace(/^(?:il|lo|la|i|gli|le|un|uno|una|l|d)\s+/i, "");

  return s.trim();
}

// Small edit-distance helper for typo tolerance ("fotosintesi" vs "fotonsintesi")
function fibLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function isPureNumericFib(s: string): boolean {
  return /^[0-9]+(?:[.,][0-9]+)?$/.test(s.trim());
}

function parseNumericFibValue(s: string): number | null {
  const norm = s.trim().replace(/\s+/g, "").replace(",", ".");
  if (/^[0-9]+(?:\.[0-9]+)?$/.test(norm)) {
    const val = parseFloat(norm);
    return isNaN(val) ? null : val;
  }
  return null;
}

// Common pedagogical synonym clusters for Italian secondary school assessments.
// Enables teachers to flexibly accept valid synonyms and conceptual equivalents in cloze tests.
const FIB_SYNONYM_CLUSTERS: readonly string[][] = [
  // Audiovisivo, cinema e formati multimediali
  ["docuserie", "docuseries", "docserie", "doc serie", "docu serie", "docu-serie", "documentario", "documentari", "docufilm", "docu film", "serie documentario", "serie documentaria", "film documentario", "reportage"],
  // Diritto, atti, prove, fonti e ricostruzione processuale
  ["fonti", "fonte", "prove", "prova", "testimonianze", "testimonianza", "indagini", "indagine", "evidenze", "evidenza", "documenti", "documento", "atti", "atto", "riscontri", "riscontro", "elementi", "materiali"],
  // Etica, deontologia professionale, codice di condotta
  ["etica", "deontologia", "etichetta", "etiquette", "morale", "correttezza", "integrita", "deontologia professionale", "etica professionale", "codice deontologico", "condotta"],
  // Autodeterminazione, indipendenza, libertà personale, autonomia, scelta
  ["autodeterminazione", "auto determinazione", "autodetermination", "auto determination", "indipendenza", "autonomia", "liberta", "liberta personale", "liberta individuale", "libera scelta", "scelta", "emancipazione"],
  // Consenso, accordo, libero arbitrio, assenso, accettazione
  ["consenso", "assenso", "accordo", "approvazione", "accettazione", "accetto", "arbitrio", "libero arbitrio", "volere", "volonta", "intesa", "patto"],
  // Codice Rosso, codice penale, tutela vittime di genere
  ["rosso", "codice rosso", "penale", "codice penale", "antiviolenza", "legge antiviolenza"],
  // Istituzioni e Diritto Costituzionale
  ["costituzione", "carta costituzionale", "statuto", "legge fondamentale", "testo costituzionale"],
  ["parlamento", "camere", "assemblea", "camera", "senato"],
  ["governo", "esecutivo", "consiglio dei ministri"],
  ["magistratura", "giudici", "tribunale", "corte", "giustizia"],
  ["presidente", "capo dello stato", "quirinale"],
  ["uguaglianza", "parita", "equita"],
  ["democrazia", "sistema democratico", "regime democratico", "repubblica"],
  ["tutela", "protezione", "difesa", "salvaguardia"],
  ["violazione", "infrazione", "trasgressione", "lesione"],
  ["reato", "delitto", "crimine", "illecito"],
  ["sanzione", "pena", "punizione", "condanna"],
  ["vittima", "persona offesa", "parte offesa"],
  // Scienze biologiche e naturali
  ["fotosintesi", "fotosintesi clorofilliana"],
  ["mitocondrio", "mitocondri"],
  ["nucleo", "nucleo cellulare"],
  ["cloroplasto", "cloroplasti"],
  ["osmosi", "diffusione"],
  ["respirazione", "respirazione cellulare"],
  ["enzima", "enzimi", "catalizzatore", "catalizzatori"],
  ["proteina", "proteine", "polipeptide"],
  ["genoma", "dna", "patrimonio genetico"],
  // Fisica e Chimica
  ["velocita", "rapidita"],
  ["forza", "spinta", "trazione"],
  ["atomo", "atomi"],
  ["molecola", "molecole"],
  ["soluzione", "miscuglio omogeneo", "miscela omogenea"],
  ["reazione", "trasformazione"],
  // Storia e Narrativa
  ["trattato", "accordo", "patto", "intesa", "convenzione"],
  ["alleanza", "coalizione", "intesa", "blocco"],
  ["rivoluzione", "rivolta", "insurrezione", "sollevazione"],
  ["monarchia", "regno", "corona"],
  ["protagonista", "personaggio principale", "eroe"],
  ["antagonista", "oppositore", "rivale", "nemico"],
  ["metafora", "analogia", "similitudine"],
  ["narratore", "voce narrante"],
  ["cronaca", "racconto", "narrazione", "resoconto"],
];

/**
 * Checks morphological equivalence for Italian words (singular/plural, compact hyphens/spaces).
 */
function areItalianInflectionsEqual(w1: string, w2: string): boolean {
  if (!w1 || !w2) return false;
  if (w1 === w2) return true;
  const c1 = w1.replace(/[\s-_]/g, "");
  const c2 = w2.replace(/[\s-_]/g, "");
  if (c1 === c2) return true;

  // Single-letter slip on compound forms (e.g. docserie vs docuserie)
  if (Math.min(c1.length, c2.length) >= 5 && fibLevenshtein(c1, c2) === 1) {
    return true;
  }

  // Common Italian noun & adjective morphological inflections (singular <-> plural):
  const isSingularPluralPair = (a: string, b: string) => {
    // -o <-> -i (documentario <-> documentari, indizio <-> indizi)
    if (a.endsWith("o") && b.endsWith("i")) {
      if (a.slice(0, -1) === b.slice(0, -1)) return true;
      if (a.endsWith("io") && a.slice(0, -2) === b.slice(0, -1)) return true;
    }
    // -a <-> -e (prova <-> prove, testimonianza <-> testimonianze)
    if (a.endsWith("a") && b.endsWith("e") && a.slice(0, -1) === b.slice(0, -1)) return true;
    // -e <-> -i (fonte <-> fonti, indagine <-> indagini, legge <-> leggi)
    if (a.endsWith("e") && b.endsWith("i") && a.slice(0, -1) === b.slice(0, -1)) return true;
    // -zione <-> -tion (calco linguistico frequente: autodeterminazione <-> autodetermination)
    if (a.endsWith("zione") && b.endsWith("tion") && a.slice(0, -5) === b.slice(0, -4)) return true;
    return false;
  };

  return isSingularPluralPair(c1, c2) || isSingularPluralPair(c2, c1);
}

/**
 * Checks if two terms belong to an accepted pedagogical synonym cluster in Italian.
 */
function areFibSynonyms(user: string, expected: string): boolean {
  if (!user || !expected) return false;
  const u = normalizeFibAnswer(user);
  const e = normalizeFibAnswer(expected);
  if (!u || !e) return false;

  for (const cluster of FIB_SYNONYM_CLUSTERS) {
    const userMatches = cluster.some((item) => areItalianInflectionsEqual(u, normalizeFibAnswer(item)));
    if (!userMatches) continue;
    const expMatches = cluster.some((item) => areItalianInflectionsEqual(e, normalizeFibAnswer(item)));
    if (expMatches) return true;
  }
  return false;
}

/**
 * Extracts expected FIB solution from item.answer (or aliases expected/solution/correctAnswer)
 * or [bracketed] text inside sentence.
 */
export function extractFibExpected(fibOrSentence: unknown, rawAnswer?: string): string {
  if (typeof rawAnswer === "string" && rawAnswer.trim()) {
    return rawAnswer.trim();
  }
  if (typeof fibOrSentence === "object" && fibOrSentence !== null) {
    const rec = fibOrSentence as Record<string, unknown>;
    for (const key of ["answer", "expected", "solution", "correctAnswer"] as const) {
      const candidate = rec[key];
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim();
      }
      if (Array.isArray(candidate)) {
        const joined = candidate
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
          .join("|");
        if (joined) return joined;
      }
    }
    if (typeof rec.sentence === "string") {
      const match = rec.sentence.match(/\[([^\]]+)\]/);
      if (match) return match[1].trim();
    }
  } else if (typeof fibOrSentence === "string") {
    const match = fibOrSentence.match(/\[([^\]]+)\]/);
    if (match) return match[1].trim();
  }
  return "";
}

// Teacher-like verdict: exact match after normalization, morphological plural/singular,
// pedagogical synonym tolerance, plus a narrow typo tolerance for genuine words.
export function isFibAnswerCorrect(
  userAns: string | undefined | null,
  fibAnswer: string | undefined | null,
  sentenceFallback?: string
): boolean {
  const user = normalizeFibAnswer(userAns);
  if (!user) return false;

  let rawTarget = fibAnswer;
  if (!rawTarget && sentenceFallback) {
    rawTarget = extractFibExpected(sentenceFallback);
  }
  if (!rawTarget) return false;

  // Also if rawTarget contains bracketed word like "[Rosso]"
  if (/\[([^\]]+)\]/.test(rawTarget)) {
    const m = rawTarget.match(/\[([^\]]+)\]/);
    if (m) rawTarget = `${rawTarget.replace(/\[[^\]]+\]/g, "")}|${m[1]}`;
  }

  // Legacy "," plus "|", ";" and "/" as alternative-answer separators
  const alternatives = String(rawTarget || "")
    .split(/[,|;/]/)
    .map((s) => normalizeFibAnswer(s))
    .filter((s) => s.length > 0);
  if (alternatives.length === 0) return false;

  const numUser = parseNumericFibValue(user);

  for (const ans of alternatives) {
    if (user === ans) return true;
    if (areItalianInflectionsEqual(user, ans)) return true;
    if (areFibSynonyms(user, ans)) return true;

    // Check numeric equivalence (e.g. "3,5" vs "3.5" or "04" vs "4")
    if (numUser !== null) {
      const numAns = parseNumericFibValue(ans);
      if (numAns !== null && numUser === numAns) return true;
    }

    // Typo tolerance: single slip in a real word (length >= 5), two slips
    // only for long terms (length >= 9). Numbers must match exactly.
    if (!isPureNumericFib(user) && !isPureNumericFib(ans)) {
      const minLen = Math.min(user.length, ans.length);
      if (minLen >= 5) {
        const allowed = minLen >= 9 ? 2 : 1;
        if (fibLevenshtein(user, ans) <= allowed) return true;
      }
    }
  }
  return false;
}

/**
 * Universal fill-in-the-blank sentence parser.
 * Splits a sentence into { before, after } surrounding the blank.
 * Handles:
 * 1. Underscores: "__", "___", "________"
 * 2. Bracketed terms: "[word]", "[...]", "[clue]" (NEVER reveals the bracketed solution word!)
 * 3. Ellipsis: "..."
 * 4. Raw answer word occurrence in the sentence
 * 5. Fallback: appends the blank at the end
 */
export function getFibSentenceParts(sentence: string, answer?: string): { before: string; after: string } {
  const s = sentence || "";

  // 1. Underscores: 2 or more underscores
  const underMatch = s.match(/_{2,}/);
  if (underMatch && underMatch.index !== undefined) {
    return {
      before: s.substring(0, underMatch.index),
      after: s.substring(underMatch.index + underMatch[0].length),
    };
  }

  // 2. Bracketed term e.g. "[autodeterminazione]" or "[...]"
  // Crucial: strips the bracketed word so the student is never shown the solution!
  const bracketMatch = s.match(/\[([^\]]+)\]/);
  if (bracketMatch && bracketMatch.index !== undefined) {
    return {
      before: s.substring(0, bracketMatch.index),
      after: s.substring(bracketMatch.index + bracketMatch[0].length),
    };
  }

  // 3. Ellipsis: 3 or more dots like "..."
  const dotMatch = s.match(/\.{3,}/);
  if (dotMatch && dotMatch.index !== undefined) {
    return {
      before: s.substring(0, dotMatch.index),
      after: s.substring(dotMatch.index + dotMatch[0].length),
    };
  }

  // 4. Exact word match of answer in sentence
  if (answer && typeof answer === "string" && answer.trim()) {
    const cleanAns = answer.trim();
    const ansEsc = cleanAns.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (ansEsc.length > 0) {
      const re = new RegExp(`\\b${ansEsc}\\b`, "i");
      const ansMatch = s.match(re);
      if (ansMatch && ansMatch.index !== undefined) {
        return {
          before: s.substring(0, ansMatch.index),
          after: s.substring(ansMatch.index + ansMatch[0].length),
        };
      }
    }
  }

  // 5. Fallback: blank at the end
  return {
    before: s ? s + " " : "",
    after: "",
  };
}
