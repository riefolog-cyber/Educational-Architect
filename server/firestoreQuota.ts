export const DEFAULT_FIRESTORE_REST_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;

export interface FirestoreQuotaCircuitOptions {
  cooldownMs?: number;
  bypassInTestMode?: boolean;
  onEnterCooldown?: (context: string, untilMs: number) => void;
}

export interface FirestoreQuotaCircuit {
  isCoolingDown: (nowMs?: number) => boolean;
  noteStatus: (status: number, context: string, nowMs?: number) => boolean;
  getCooldownRemainingMs: (nowMs?: number) => number;
  reset: () => void;
}

/**
 * Lightweight circuit breaker for server-side Firestore REST calls.
 * When Firestore responds with HTTP 429 (RESOURCE_EXHAUSTED), pauses REST traffic
 * for `cooldownMs` so in-memory RAM relays can continue serving live sessions
 * without burning additional failed requests.
 */
export function createFirestoreQuotaCircuit(
  options: FirestoreQuotaCircuitOptions = {}
): FirestoreQuotaCircuit {
  const cooldownMs = Math.max(1_000, options.cooldownMs ?? DEFAULT_FIRESTORE_REST_QUOTA_COOLDOWN_MS);
  const bypassInTestMode = options.bypassInTestMode !== false;
  let cooldownUntilMs = 0;

  const isBypassed = () => bypassInTestMode && process.env.DISABLE_AUTO_LISTEN === "1";

  const isCoolingDown = (nowMs = Date.now()): boolean => {
    if (isBypassed()) return false;
    return nowMs < cooldownUntilMs;
  };

  const noteStatus = (status: number, context: string, nowMs = Date.now()): boolean => {
    if (isBypassed() || status !== 429) return false;
    const wasCooling = nowMs < cooldownUntilMs;
    cooldownUntilMs = nowMs + cooldownMs;
    if (!wasCooling && options.onEnterCooldown) {
      options.onEnterCooldown(context, cooldownUntilMs);
    }
    return true;
  };

  const getCooldownRemainingMs = (nowMs = Date.now()): number => {
    if (isBypassed()) return 0;
    return Math.max(0, cooldownUntilMs - nowMs);
  };

  const reset = () => {
    cooldownUntilMs = 0;
  };

  return {
    isCoolingDown,
    noteStatus,
    getCooldownRemainingMs,
    reset,
  };
}
