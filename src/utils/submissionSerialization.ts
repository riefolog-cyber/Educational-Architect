/**
 * Safe bounded JSON serialization helpers for Firestore submission documents.
 * Ensures stored strings always remain valid JSON within Firestore's field size limits
 * (avoiding brutal string truncation that would corrupt stored exam or evaluation data).
 */

const HARD_MAX_STORED_EXAM_CHARS = 580_000;

const MAX_SERIALIZE_DEPTH = 32;

function stripInlineBase64ImagesDeep(val: any, depth = 0): any {
  if (depth > MAX_SERIALIZE_DEPTH) return null;
  if (typeof val === "string") {
    return val.startsWith("data:image/") && val.length > 512 ? "" : val;
  }
  if (Array.isArray(val)) return val.map((item) => stripInlineBase64ImagesDeep(item, depth + 1));
  if (val && typeof val === "object") {
    const out: Record<string, any> = {};
    for (const k of Object.keys(val)) {
      if (k === "images" || k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = stripInlineBase64ImagesDeep(val[k], depth + 1);
    }
    return out;
  }
  return val;
}

/**
 * Serializes an exam payload safely for Firestore `Domande_Esame` (<= 600 KB).
 * Always strips embedded base64 images (`images` map and inline `data:image/...` blobs)
 * so student submission documents stay compact and avoid multiplying Firestore Read Units
 * across every student in a class.
 */
export function serializeExamForSubmission(examData: any): string {
  try {
    const { images: _images, ...withoutImages } = examData || {};
    const stripped = stripInlineBase64ImagesDeep(withoutImages);
    const compact = JSON.stringify(stripped ?? {});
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
