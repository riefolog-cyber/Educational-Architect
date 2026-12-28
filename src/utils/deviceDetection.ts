/**
 * Lightweight browser device-detection helpers kept separate from the main
 * grading/sanitization utils bundle so the public landing chunk stays lean.
 */

export function isAppleMobile(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || (navigator as any).vendor || "";
  if (/iPhone|iPod|iPad/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && typeof document !== "undefined" && "ontouchend" in document;
}

/**
 * Detects smartphones and touch tablets (Android, iPhone, iPad) where screen/viewport
 * heuristics differ from desktop browsers.
 */
export function isMobileTouchDevice(): boolean {
  if (isAppleMobile()) return true;
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || (navigator as any).vendor || "";
  if (/Android|Mobile|Tablet|IEMobile|Opera Mini/i.test(ua)) return true;
  const coarsePointer =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  return coarsePointer && (navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 1024;
}
