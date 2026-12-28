import type React from "react";

/**
 * Pure ARIA Tabs keyboard index resolver (WAI-ARIA APG Tabs Pattern).
 * Supports ArrowRight, ArrowLeft, Home, and End with circular wrapping.
 */
export function computeNextTabIndex(key: string, currentIndex: number, count: number): number {
  if (!Number.isInteger(count) || count <= 0) return -1;
  if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= count) return -1;
  if (key === "ArrowRight") return (currentIndex + 1) % count;
  if (key === "ArrowLeft") return (currentIndex - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return -1;
}

/**
 * Shared keydown handler for horizontal ARIA tablists (`role="tablist"`).
 * Moves focus and activates the target tab on ArrowLeft/ArrowRight/Home/End.
 */
export function handleTablistKeyDown(e: React.KeyboardEvent<HTMLElement>): void {
  const tabs: HTMLButtonElement[] = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])')
  );
  if (tabs.length === 0) return;
  const activeEl = typeof document !== "undefined" ? (document.activeElement as HTMLButtonElement | null) : null;
  const currentIdx = activeEl ? tabs.indexOf(activeEl) : -1;
  const nextIdx = computeNextTabIndex(e.key, currentIdx, tabs.length);
  if (nextIdx >= 0) {
    e.preventDefault();
    const target = tabs[nextIdx];
    target?.focus();
    target?.click();
  }
}

/**
 * Shared keydown handler for segmented toggle groups (`role="group"` with `aria-pressed` buttons).
 */
export function handleSegmentedKeyDown(e: React.KeyboardEvent<HTMLElement>): void {
  const buttons: HTMLButtonElement[] = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>('button[aria-pressed]:not([disabled])')
  );
  if (buttons.length === 0) return;
  const activeEl = typeof document !== "undefined" ? (document.activeElement as HTMLButtonElement | null) : null;
  const currentIdx = activeEl ? buttons.indexOf(activeEl) : -1;
  const nextIdx = computeNextTabIndex(e.key, currentIdx, buttons.length);
  if (nextIdx >= 0) {
    e.preventDefault();
    const target = buttons[nextIdx];
    target?.focus();
    target?.click();
  }
}
