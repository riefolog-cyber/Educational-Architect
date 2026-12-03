import React, { lazy } from "react";

export function isChunkOrModuleFetchError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "").toLowerCase();
  return (
    msg.includes("failed to fetch dynamically imported module") ||
    msg.includes("importing a module script failed") ||
    msg.includes("loading chunk") ||
    msg.includes("outdated optimize dep")
  );
}

/**
 * Detects React duplicate-runtime errors caused when a long-lived browser tab
 * lazy-loads a module after a Vite dev-server restart or dependency re-optimization
 * assigned a newer `?v=` query hash to the React chunk.
 */
export function isStaleReactInstanceError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "").toLowerCase();
  return (
    msg.includes("invalid hook call") ||
    (msg.includes("cannot read properties of null") &&
      (msg.includes("reading 'usestate'") ||
        msg.includes("reading 'useeffect'") ||
        msg.includes("reading 'useref'") ||
        msg.includes("reading 'usememo'") ||
        msg.includes("reading 'usecallback'") ||
        msg.includes("reading 'usecontext'") ||
        msg.includes("reading 'usereducer'") ||
        msg.includes("reading 'usesyncexternalstore'")))
  );
}

/**
 * Triggers a single guarded full-page reload (max once per 15s per key) so all
 * modules and Vite pre-bundled dependencies resynchronize on the same hash.
 * Returns true if a reload was initiated.
 */
export function triggerGuardedPageReload(reloadFlagKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const lastReload = Number(sessionStorage.getItem(reloadFlagKey) || "0");
    const now = Date.now();
    if (!Number.isFinite(lastReload) || now - lastReload > 15000) {
      sessionStorage.setItem(reloadFlagKey, String(now));
      window.location.reload();
      return true;
    }
  } catch {}
  return false;
}

export interface LazyModuleWithReactRef<T extends React.ComponentType<any>> {
  default: T;
  __moduleReact?: unknown;
}

/**
 * Wraps React.lazy with:
 * 1. Transient network/proxy retries
 * 2. Pre-render React singleton identity check (`__moduleReact !== React`) so a
 *    stale tab never executes hooks against a mismatched Vite dep chunk hash
 * 3. Guarded one-shot page reload on chunk fetch or stale-dep mismatch
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<LazyModuleWithReactRef<T>>,
  moduleKey: string,
  retries = 3
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const reloadFlagKey = `ea_module_reload_${moduleKey}`;
    let lastError: unknown;
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const mod = await factory();

        // Guard BEFORE rendering: if the lazy chunk evaluated a different React
        // runtime instance than the host shell, reload cleanly before any hook runs.
        if (mod.__moduleReact && mod.__moduleReact !== React) {
          if (triggerGuardedPageReload(reloadFlagKey)) {
            return new Promise<LazyModuleWithReactRef<T>>(() => {});
          }
          throw new Error(
            "Versione dei moduli non allineata dopo un aggiornamento. Ricarica la pagina."
          );
        }

        try {
          sessionStorage.removeItem(reloadFlagKey);
        } catch {}
        return mod;
      } catch (err) {
        lastError = err;
        if (attempt < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
      }
    }

    if (
      (isChunkOrModuleFetchError(lastError) || isStaleReactInstanceError(lastError)) &&
      triggerGuardedPageReload(reloadFlagKey)
    ) {
      return new Promise<LazyModuleWithReactRef<T>>(() => {});
    }

    throw lastError;
  });
}
