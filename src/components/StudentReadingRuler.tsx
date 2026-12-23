import React, { useEffect, useRef } from "react";

interface StudentReadingRulerProps {
  active: boolean;
  contrastTheme: "dark" | "sepia" | "light";
}

/**
 * Zero-rerender BES/DSA horizontal reading guide (Legge 170/2010).
 * Tracks both desktop pointer and touchscreen touch coordinates using
 * requestAnimationFrame + compositor-only translate3d transforms directly
 * on a DOM ref, avoiding React re-renders of the parent exam workspace.
 */
const StudentReadingRuler: React.FC<StudentReadingRulerProps> = ({
  active,
  contrastTheme,
}) => {
  const bandRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) return;

    let rafId: number | null = null;
    let latestY =
      typeof window !== "undefined" ? Math.round(window.innerHeight * 0.4) : 240;

    const applyPosition = () => {
      rafId = null;
      const el = bandRef.current;
      if (el) {
        el.style.transform = `translate3d(0, ${Math.max(0, latestY - 24)}px, 0)`;
      }
    };

    const scheduleY = (clientY: number) => {
      if (!Number.isFinite(clientY)) return;
      latestY = clientY;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(applyPosition);
    };

    const handlePointerMove = (e: PointerEvent) => {
      scheduleY(e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 0) {
        scheduleY(e.touches[0].clientY);
      }
    };

    applyPosition();
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("touchstart", handleTouchMove, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("touchstart", handleTouchMove);
      window.removeEventListener("touchmove", handleTouchMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [active]);

  if (!active) return null;

  const themeClass =
    contrastTheme === "sepia"
      ? "bg-amber-600/15 border-amber-700/45"
      : contrastTheme === "light"
      ? "bg-amber-400/20 border-amber-600/45"
      : "bg-amber-400/12 border-amber-400/40";

  return (
    <div
      ref={bandRef}
      aria-hidden="true"
      className={`fixed top-0 left-0 right-0 h-12 pointer-events-none z-50 border-y-2 will-change-transform ${themeClass}`}
    />
  );
};

export default React.memo(StudentReadingRuler);
