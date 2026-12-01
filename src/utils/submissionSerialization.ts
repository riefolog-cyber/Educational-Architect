/**
 * Safe bounded JSON serialization helpers for Firestore submission documents.
 * Ensures stored strings always remain valid JSON within Firestore's field size limits
 * (avoiding brutal string truncation that would corrupt stored exam or evaluation data).
 */

const MAX_STORED_EXAM_CHARS = 500_000;
const HARD_MAX_STORED_EXAM_CHARS = 580_000;

function stripInlineBase64ImagesDeep(val: any): any {
  if (typeof val === "string") {
    return val.startsWith("data:image/") && val.length > 512 ? "" : val;
  }
  if (Array.isArray(val)) return val.map(stripInlineBase64ImagesDeep);
  if (val && typeof val === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === "images") continue;
      out[k] = stripInlineBase64ImagesDeep(v);
    }
    return out;
  }
  return val;
}

/**
 * Serializes an exam payload safely for Firestore `Domande_Esame` (<= 600 KB),
 * progressively stripping embedded images only when needed and guaranteeing valid JSON.
 */
export function serializeExamForSubmission(examData: any): string {
  try {
    const full = JSON.stringify(examData ?? {});
    if (full.length <= MAX_STORED_EXAM_CHARS) return full;

    const { images, ...withoutImages } = examData || {};
    let compact = JSON.stringify(withoutImages);
    if (compact.length > MAX_STORED_EXAM_CHARS) {
      compact = JSON.stringify(stripInlineBase64ImagesDeep(withoutImages));
    }
    if (typeof console !== "undefined" && typeof console.warn === "function") {
      console.warn(
        `[Firestore] Esame di ${Math.round(full.length / 1024)} KB: archivio la copia senza immagini (${images ? Object.keys(images).length : 0}) per stare nel limite del documento.`
      );
    }
    if (compact.length <= HARD_MAX_STORED_EXAM_CHARS) return compact;

    // Last-resort safety cap so firestore.rules (<= 600KB) never rejects the submission
    const minimal = {
      title: String(examData?.title || "").slice(0, 300),
      multipleChoice: Array.isArray(withoutImages?.multipleChoice) ? withoutImages.multipleChoice : undefined,
      openEnded: Array.isArray(withoutImages?.openEnded) ? withoutImages.openEnded : undefined,
      fillInTheBlank: Array.isArray(withoutImages?.fillInTheBlank) ? withoutImages.fillInTheBlank : undefined,
      reflectionQuestions: Array.isArray(withoutImages?.reflectionQuestions) ? withoutImages.reflectionQuestions : undefined,
      sections: Array.isArray(withoutImages?.sections) ? withoutImages.sections : undefined,
    };
    const minimalJson = JSON.stringify(stripInlineBase64ImagesDeep(minimal));
    return minimalJson.length <= HARD_MAX_STORED_EXAM_CHARS
      ? minimalJson
      : JSON.stringify({ title: String(examData?.title || "").slice(0, 300) });
  } catch {
    return "{}";
  }
}

/**
 * Serializes any JSON-compatible object within `maxLen` characters,
 * falling back to `fallbackObj` rather than truncating mid-JSON.
 */
export function serializeBoundedJson(obj: any, maxLen: number, fallbackObj: any = {}): string {
  try {
    const s = JSON.stringify(obj ?? fallbackObj);
    if (s.length <= maxLen) return s;
    const stripped = JSON.stringify(stripInlineBase64ImagesDeep(obj ?? fallbackObj));
    if (stripped.length <= maxLen) return stripped;
  } catch {}
  try {
    return JSON.stringify(fallbackObj);
  } catch {
    return "{}";
  }
}
