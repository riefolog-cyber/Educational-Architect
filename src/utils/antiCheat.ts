export interface SplitScreenDetection {
  isSplit: boolean;
  reason?: string;
  ratio: number;
  mode?: "vertical" | "horizontal" | "floating";
}

export interface SplitScreenGeometryInput {
  screenW: number;
  screenH: number;
  innerW: number;
  innerH: number;
  isMobileTouch: boolean;
  isIPhone: boolean;
  isInputFocused: boolean;
  isKeyboardShiftActive: boolean;
}

/**
 * Pure split-screen / multi-window geometry evaluator.
 *
 * Key invariant:
 * - Virtual on-screen keyboards shrink viewport HEIGHT on mobile touch devices only.
 * - Desktop PCs have no virtual keyboard, so focusing a textarea/input MUST NEVER
 *   disable split-screen or reduced-window detection.
 * - On mobile tablets (Android / iPad), horizontal side-by-side split-screen shrinks
 *   WIDTH, so horizontal detection remains active even while typing; only vertical
 *   height-based checks are paused during the mobile soft-keyboard grace window.
 * - iPhone/iPod cannot run two apps side-by-side, so geometry-only detection is skipped.
 */
export function evaluateSplitScreenGeometry(input: SplitScreenGeometryInput): SplitScreenDetection {
  const screenH = Math.max(1, Number(input.screenH) || 1);
  const screenW = Math.max(1, Number(input.screenW) || 1);
  const innerH = Math.max(1, Number(input.innerH) || 1);
  const innerW = Math.max(1, Number(input.innerW) || 1);

  const heightRatio = innerH / screenH;
  const widthRatio = innerW / screenW;
  const isPortrait = screenH >= screenW;

  if (input.isIPhone) {
    return {
      isSplit: false,
      ratio: isPortrait ? heightRatio : widthRatio,
    };
  }

  const suppressHeightForMobileKeyboard =
    input.isMobileTouch && (input.isInputFocused || input.isKeyboardShiftActive);

  // 1. Vertical split screen (portrait: e.g., WhatsApp on top, exam on bottom)
  if (!suppressHeightForMobileKeyboard && isPortrait && heightRatio < 0.62) {
    return {
      isSplit: true,
      reason: `Altezza visuale ridotta al ${Math.round(heightRatio * 100)}% dello schermo. Rilevata suddivisione schermo verticale (Split Screen / Multi-Finestra).`,
      ratio: heightRatio,
      mode: "vertical",
    };
  }

  // 2. Horizontal split screen (side-by-side apps on desktop or tablet landscape)
  // Always active even when an input is focused (keyboards never shrink viewport width).
  if (!isPortrait && widthRatio < 0.62) {
    return {
      isSplit: true,
      reason: `Larghezza visuale ridotta al ${Math.round(widthRatio * 100)}% dello schermo. Rilevata suddivisione schermo orizzontale (Split Screen affiancato).`,
      ratio: widthRatio,
      mode: "horizontal",
    };
  }

  // 3. Floating window / Pop-up view / Picture-in-picture view
  if (!suppressHeightForMobileKeyboard && heightRatio < 0.68 && widthRatio < 0.68) {
    return {
      isSplit: true,
      reason: `Finestra ridotta (${Math.round(widthRatio * 100)}% x ${Math.round(heightRatio * 100)}%). Rilevata finestra ridotta o fluttuante.`,
      ratio: Math.min(heightRatio, widthRatio),
      mode: "floating",
    };
  }

  return {
    isSplit: false,
    ratio: isPortrait ? heightRatio : widthRatio,
  };
}

/**
 * Verifies that a Firestore or server-relay payload represents an EXPLICIT
 * teacher unlock for the student's current lock (never a missing `locked` field
 * or an older unlock from a prior incident).
 */
export function isValidRemoteUnlockForCurrentLock(
  data: any,
  localLockedAtMs: number,
  localLockId: string,
  lastSeenUnlockId: string | null
): boolean {
  if (!data || data.locked === true || data.lockState === "locked") return false;
  if (data.locked !== false || data.lockState !== "unlocked") return false;
  const rId = typeof data.remoteUnlockId === "string" ? data.remoteUnlockId.trim() : "";
  if (!rId) return false;
  if (lastSeenUnlockId !== null && rId === lastSeenUnlockId) {
    return false;
  }
  const unlockedLockId = typeof data.unlockedLockId === "string" ? data.unlockedLockId.trim() : "";
  if (unlockedLockId && localLockId && unlockedLockId === localLockId) {
    return true;
  }
  const unlockedAtMs = data.unlockedAt ? Date.parse(String(data.unlockedAt)) : NaN;
  if (!isNaN(unlockedAtMs) && localLockedAtMs > 0) {
    return unlockedAtMs >= localLockedAtMs - 3000;
  }
  if (unlockedLockId && localLockId && unlockedLockId !== localLockId) {
    return false;
  }
  return lastSeenUnlockId !== null && rId !== lastSeenUnlockId;
}

const NATIVE_PICKER_INPUT_TYPES = new Set([
  "date",
  "time",
  "datetime-local",
  "month",
  "week",
  "color",
]);

/**
 * Returns true if the focused element opens an OS-native popup widget
 * (dropdown list or calendar/clock picker) that can transiently fire `window.blur`
 * while the student is still on the visible exam tab.
 */
export function isNativeFormPickerElement(el: { tagName?: string; type?: string } | null | undefined): boolean {
  if (!el || !el.tagName) return false;
  const tag = String(el.tagName).toUpperCase();
  if (tag === "SELECT") return true;
  if (tag === "INPUT") {
    const inputType = String(el.type || "").toLowerCase().trim();
    return NATIVE_PICKER_INPUT_TYPES.has(inputType);
  }
  return false;
}

const BLOCKED_BEFORE_INPUT_TYPES = new Set([
  "insertFromPaste",
  "insertFromPasteAsQuotation",
  "insertFromDrop",
]);

/**
 * Catches paste & drag-drop insertions via `beforeinput` (mobile clipboard bar,
 * browser Edit -> Paste menu, paste-and-match-style, etc.).
 */
export function shouldBlockBeforeInputType(inputType: string | null | undefined): boolean {
  return typeof inputType === "string" && BLOCKED_BEFORE_INPUT_TYPES.has(inputType);
}

/**
 * Returns true only when a copy/cut operation is strictly confined to an editable
 * student answer control (`input`, `textarea`, or `contenteditable="true"`).
 * Prevents copying exam prompts when selection spans across non-editable DOM nodes.
 */
export function isCopyCutStrictlyInsideEditable(
  target: EventTarget | null,
  selection: Selection | null | undefined
): boolean {
  const isNodeInsideEditable = (node: Node | EventTarget | null | undefined): boolean => {
    if (!node) return false;
    const el =
      (node as Element).nodeType === 1
        ? (node as Element)
        : (node as Node).parentElement;
    if (!el || typeof el.closest !== "function") return false;
    return !!el.closest('input, textarea, [contenteditable="true"]');
  };

  if (!isNodeInsideEditable(target)) return false;

  // If the browser exposes a non-collapsed DOM text selection (outside input/textarea value selection),
  // make sure both endpoints of that selection are inside an editable element.
  if (selection && !selection.isCollapsed) {
    const selectedText = typeof selection.toString === "function" ? selection.toString() : "";
    if (selectedText.length > 0) {
      if (!isNodeInsideEditable(selection.anchorNode) || !isNodeInsideEditable(selection.focusNode)) {
        return false;
      }
    }
  }
  return true;
}
