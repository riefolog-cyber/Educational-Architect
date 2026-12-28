/**
 * Pure, dependency-free scholastic class label normalizer.
 * Kept separate from classGrouping.ts so the public landing bundle
 * does not transitively import heavy grading or Zero-PII roster modules.
 */

export const UNSPECIFIED_CLASS_LABEL = "Classe non specificata";

/**
 * Normalizes a scholastic class identifier (e.g. " 3ª a ", "4 b inf" -> "3A", "4B INF").
 */
export function normalizeClassLabel(raw: string | undefined | null): string {
  if (!raw || typeof raw !== "string") return "";
  let cleaned = raw
    .trim()
    .replace(/^[\(\[\{\s]+|[\)\]\}\s]+$/g, "")
    .replace(/[°ªº\^]/g, "")
    .replace(/\s+/g, " ")
    .toUpperCase();

  if (!cleaned || cleaned === "-" || cleaned === "—" || cleaned === "N/D" || cleaned === "N/A") {
    return "";
  }
  if (cleaned === UNSPECIFIED_CLASS_LABEL.toUpperCase()) {
    return "";
  }

  // Collapse spacing between year digit and section letter(s), e.g. "3 A" -> "3A", "2 AIO" -> "2AIO", "4 B INF" -> "4B INF"
  cleaned = cleaned.replace(/^([1-5])\s+([A-Z]{1,3})(?=$|\s|-)/, "$1$2");
  return cleaned.slice(0, 40);
}
