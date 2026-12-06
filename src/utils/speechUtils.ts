export const MAX_TTS_TEXT_CHARS = 1600;

export type TtsVoiceName = "Kore" | "Charon";
export type TtsSpeedRate = 0.85 | 1 | 1.15;

export const TTS_VOICE_OPTIONS: ReadonlyArray<{ id: TtsVoiceName; label: string }> = [
  { id: "Kore", label: "Chiara (Nitida)" },
  { id: "Charon", label: "Marco (Calda)" },
];

export const TTS_SPEED_OPTIONS: ReadonlyArray<{ rate: TtsSpeedRate; label: string }> = [
  { rate: 0.85, label: "0.85× Lenta" },
  { rate: 1, label: "1× Normale" },
  { rate: 1.15, label: "1.15× Rapida" },
];

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: " e ",
  quot: '"',
  apos: "'",
  lt: " minore di ",
  gt: " maggiore di ",
  ndash: "-",
  mdash: ", ",
  hellip: "...",
  agrave: "à",
  egrave: "è",
  eacute: "é",
  igrave: "ì",
  ograve: "ò",
  ugrave: "ù",
  Agrave: "À",
  Egrave: "È",
  Eacute: "É",
  Igrave: "Ì",
  Ograve: "Ò",
  Ugrave: "Ù",
  deg: " gradi ",
  times: " per ",
  divide: " diviso ",
  plusmn: " più o meno ",
};

function isSafeCodePoint(cp: number): boolean {
  return Number.isFinite(cp) && cp >= 32 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff);
}

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const cp = parseInt(entity.slice(2), 16);
      return isSafeCodePoint(cp) ? String.fromCodePoint(cp) : " ";
    }
    if (entity.startsWith("#")) {
      const cp = parseInt(entity.slice(1), 10);
      return isSafeCodePoint(cp) ? String.fromCodePoint(cp) : " ";
    }
    return entity in NAMED_HTML_ENTITIES ? NAMED_HTML_ENTITIES[entity] : full;
  });
}

/**
 * Cleans exam text (questions, multiple-choice options, workbook passages/blanks)
 * so Italian speech synthesis sounds natural and fluent without reading raw
 * HTML tags, HTML entities, markdown symbols, or underscores aloud.
 */
export function prepareTextForSpeech(rawText: string, maxChars = MAX_TTS_TEXT_CHARS): string {
  const input = String(rawText || "");
  if (!input.trim()) return "";

  let cleaned = input
    // Normalize Windows/Mac line breaks
    .replace(/\r\n?/g, "\n")
    // Convert HTML structural line breaks and block closures into natural pauses, then strip remaining tags
    .replace(/<\s*br\s*\/?>/gi, ". ")
    .replace(/<\/\s*(?:p|div|li|h[1-6]|tr|blockquote)\s*>/gi, ". ")
    .replace(/<[^>]+>/g, " ");

  // Decode HTML entities after stripping tags so &lt; / &gt; stay readable math/text
  cleaned = decodeHtmlEntities(cleaned)
    // Convert fill-in-the-blank underscores or bracketed blanks into a natural Italian cue
    .replace(/\[(?:\s|_|\.{2,}|-{2,})+\]/g, ", spazio da completare, ")
    .replace(/_{3,}/g, ", spazio da completare, ")
    // Strip markdown code blocks/inline code markers while preserving text
    .replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, " $1 ")
    .replace(/`([^`]+)`/g, "$1")
    // Strip markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, "$1")
    // Strip markdown headings, bold/italic markers, and leading list bullets
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/^\s*[-*•]\s+/gm, "")
    // Replace common exam/math/STEM symbols with spoken Italian equivalents
    .replace(/\s*→\s*/g, " diventa ")
    .replace(/\s*⇒\s*/g, " implica ")
    .replace(/\s*←\s*/g, " deriva da ")
    .replace(/\s*↔\s*/g, " in doppio senso con ")
    .replace(/\s*≠\s*/g, " diverso da ")
    .replace(/\s*≈\s*/g, " circa uguale a ")
    .replace(/\s*≥\s*/g, " maggiore o uguale a ")
    .replace(/\s*≤\s*/g, " minore o uguale a ")
    .replace(/\s*±\s*/g, " più o meno ")
    .replace(/\s*÷\s*/g, " diviso ")
    .replace(/(\d)\s*×\s*(\d)/g, "$1 per $2")
    .replace(/°\s*C\b/g, " gradi Celsius")
    .replace(/°\s*F\b/g, " gradi Fahrenheit")
    .replace(/°/g, " gradi")
    .replace(/²/g, " al quadrato")
    .replace(/³/g, " al cubo")
    .replace(/√\s*/g, "radice quadrata di ")
    .replace(/∞/g, " infinito ")
    // Convert paragraph/line breaks into gentle sentence pauses
    .replace(/\n+/g, ". ")
    // Collapse redundant punctuation & spaces
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/\.{2,}/g, ".")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;:]+/, "")
    .trim();

  if (cleaned.length > maxChars) {
    const slice = cleaned.slice(0, maxChars);
    const lastBreak = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("? "), slice.lastIndexOf("! "), slice.lastIndexOf(", "));
    cleaned = (lastBreak > maxChars * 0.65 ? slice.slice(0, lastBreak + 1) : slice).trim();
  }

  return cleaned;
}

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

/**
 * Scores and picks the most natural-sounding Italian voice available
 * in the browser's SpeechSynthesis engine (used as seamless fallback
 * when server-side neural TTS is unavailable or offline).
 */
export function pickBestItalianSpeechVoice<T extends SpeechVoiceLike>(voices: readonly T[]): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const italianVoices = voices.filter((v) => {
    const lang = String(v?.lang || "").toLowerCase().replace("_", "-");
    return lang === "it" || lang.startsWith("it-");
  });
  if (italianVoices.length === 0) return null;

  const scoreVoice = (v: SpeechVoiceLike): number => {
    const name = String(v.name || "");
    const lowerName = name.toLowerCase();
    const lang = String(v.lang || "").toLowerCase().replace("_", "-");
    let score = 0;

    // Strongly prefer standard Italian (it-IT)
    if (lang === "it-it") score += 20;
    else if (lang.startsWith("it")) score += 10;

    // Neural / Natural / Enhanced / Online voices sound dramatically better than basic OS voices
    if (/\b(natural|neural|wavenet|studio)\b/i.test(name)) score += 65;
    if (/\b(enhanced|premium|high quality|hq)\b/i.test(name)) score += 50;
    if (/\bonline\b/i.test(name)) score += 35;

    // Known high-quality Italian voice personas across Chrome, Edge, macOS, iOS, Android
    if (/google\s+italiano/i.test(name)) score += 55;
    if (/\b(elsa|isabella|diego|federica|paola|alice|luca|cosimo)\b/i.test(name)) score += 30;
    if (/microsoft/i.test(name) && /\b(natural|online)\b/i.test(name)) score += 20;
    if (/siri/i.test(name)) score += 40;

    // Slightly prefer cloud/network voices when not explicitly penalized
    if (v.localService === false) score += 10;

    // Penalize notably robotic / legacy synthesizers
    if (/\b(espeak|festival|compact|eloquence|reed|sandy|shelley|grandma|grandpa|eddy|flo|rocko)\b/i.test(lowerName)) {
      score -= 60;
    }

    if (v.default) score += 2;
    return score;
  };

  let best = italianVoices[0];
  let bestScore = scoreVoice(best);
  for (let i = 1; i < italianVoices.length; i++) {
    const candidate = italianVoices[i];
    const candidateScore = scoreVoice(candidate);
    if (candidateScore > bestScore) {
      best = candidate;
      bestScore = candidateScore;
    }
  }
  return best;
}
