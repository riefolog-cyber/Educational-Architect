export type PreviewPrintMode = "none" | "student" | "teacher_key";

export interface PreviewPrintFlags {
  /** True while any print job (student blank sheet or teacher answer key) is active. */
  isPrinting: boolean;
  /** True only when the teacher explicitly triggered "Stampa Chiave Docente A4". */
  isTeacherKeyPrint: boolean;
  /** True when answer keys should be displayed on screen or in the active teacher-key print. */
  showKeyContent: boolean;
  /** True ONLY when answers are allowed to appear in `@media print` output. */
  allowKeyInPrint: boolean;
}

/**
 * Resolves the safe print/display visibility flags for ExamPreviewModal.
 *
 * Security invariant:
 * - `allowKeyInPrint` is ONLY true when `printMode === "teacher_key"` (explicit opt-in).
 * - Whenever `printMode === "student"` (normal A4 print OR browser Ctrl+P / Cmd+P),
 *   both `showKeyContent` and `allowKeyInPrint` are strictly `false`.
 * - On screen (`printMode === "none"`), `showKeyContent` follows `showTeacherKey`,
 *   while `allowKeyInPrint` stays `false` so CSS `@media print` defensively masks keys.
 */
export function resolvePreviewPrintFlags(
  showTeacherKey: boolean,
  printMode: PreviewPrintMode
): PreviewPrintFlags {
  const isTeacherKeyPrint = printMode === "teacher_key";
  const isStudentPrint = printMode === "student";
  return {
    isPrinting: printMode !== "none",
    isTeacherKeyPrint,
    showKeyContent: isTeacherKeyPrint || (showTeacherKey && !isStudentPrint),
    allowKeyInPrint: isTeacherKeyPrint,
  };
}

/**
 * Resolves what print mode `window.onbeforeprint` must enforce.
 * Browser-native print shortcuts (Ctrl+P / Cmd+P / File->Print) arrive while
 * `currentMode === "none"` and are ALWAYS forced into `"student"` (blank sheet),
 * guaranteeing zero accidental answer-key leakage.
 */
export function resolveBeforePrintMode(currentMode: PreviewPrintMode): PreviewPrintMode {
  return currentMode === "teacher_key" ? "teacher_key" : "student";
}
