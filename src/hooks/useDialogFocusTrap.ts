import { useEffect, useRef, type RefObject } from "react";

export const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/**
 * Pure helper computing the next focusable index when cycling inside a dialog.
 * - `currentIndex === -1` (focus outside container): Tab moves to 0, Shift+Tab moves to last.
 * - Normal Tab wraps from `total - 1` -> `0`.
 * - Shift+Tab wraps from `0` -> `total - 1`.
 */
export function computeNextFocusIndex(
  currentIndex: number,
  total: number,
  shiftKey: boolean
): number {
  if (!Number.isInteger(total) || total <= 0) return -1;
  if (total === 1) return 0;
  if (currentIndex < 0 || currentIndex >= total) {
    return shiftKey ? total - 1 : 0;
  }
  if (shiftKey) {
    return currentIndex === 0 ? total - 1 : currentIndex - 1;
  }
  return currentIndex === total - 1 ? 0 : currentIndex + 1;
}

export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (el.hasAttribute("disabled") || el.getAttribute("aria-hidden") === "true") return false;
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  });
}

/**
 * Traps keyboard Tab / Shift+Tab focus inside an open modal dialog, optionally
 * handles Escape, and restores focus to the triggering element on close/unmount.
 */
export function useDialogFocusTrap(
  isOpen: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onEscapeOrOptions?: (() => void) | { onEscape?: () => void }
): void {
  const onEscape =
    typeof onEscapeOrOptions === "function" ? onEscapeOrOptions : onEscapeOrOptions?.onEscape;
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusInitial = () => {
      const container = containerRef.current;
      if (!container) return;
      if (container.contains(document.activeElement)) return;
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        if (!container.hasAttribute("tabindex")) {
          container.setAttribute("tabindex", "-1");
        }
        container.focus({ preventScroll: true });
      }
    };

    const rafId =
      typeof window !== "undefined" && typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame(focusInitial)
        : null;
    if (rafId === null) focusInitial();

    const handleKeyDown = (e: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) return;

      if (e.key === "Escape" && onEscapeRef.current) {
        e.stopPropagation();
        onEscapeRef.current();
        return;
      }

      if (e.key !== "Tab") return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const currentIdx = active ? focusables.indexOf(active) : -1;

      if (currentIdx === -1) {
        e.preventDefault();
        const targetIdx = computeNextFocusIndex(-1, focusables.length, e.shiftKey);
        focusables[targetIdx]?.focus();
        return;
      }

      const isAtBoundary =
        (!e.shiftKey && currentIdx === focusables.length - 1) ||
        (e.shiftKey && currentIdx === 0);

      if (isAtBoundary) {
        e.preventDefault();
        const nextIdx = computeNextFocusIndex(currentIdx, focusables.length, e.shiftKey);
        focusables[nextIdx]?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      if (rafId !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafId);
      }
      document.removeEventListener("keydown", handleKeyDown, true);
      if (previouslyFocused && previouslyFocused.isConnected) {
        try {
          previouslyFocused.focus({ preventScroll: true });
        } catch {
          // Ignore if previously focused element is no longer focusable
        }
      }
    };
  }, [isOpen, containerRef]);
}
