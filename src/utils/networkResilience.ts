/**
 * Client-side network resilience helpers for exam submission, grading polling,
 * and Firestore persistence. Designed for flaky school Wi-Fi so a stalled TCP
 * socket or brief proxy blip never freezes a student or teacher screen.
 */

export class RequestTimeoutError extends Error {
  readonly isTimeout = true;
  readonly timeoutMs: number;

  constructor(timeoutMs: number, message?: string) {
    super(message || `Richiesta scaduta dopo ${Math.round(timeoutMs / 1000)}s per rete lenta o bloccata.`);
    this.name = "RequestTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export function isRequestTimeoutError(err: unknown): err is RequestTimeoutError {
  return Boolean(
    err &&
      typeof err === "object" &&
      ((err as any).isTimeout === true || (err as any).name === "RequestTimeoutError")
  );
}

/**
 * HTTP status codes that represent temporary gateway/proxy/backpressure issues
 * rather than a permanent validation or authorization failure.
 */
export function isTransientProxyStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
}

/**
 * Performs `fetch()` with a strict per-request timeout while still honoring an
 * optional external AbortSignal (e.g., component unmount or manual cancel).
 * Throws `RequestTimeoutError` on timeout, or `AbortError` when aborted externally.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 15_000,
  externalSignal?: AbortSignal
): Promise<Response> {
  const upstreamSignals: AbortSignal[] = [];
  if (externalSignal) upstreamSignals.push(externalSignal);
  if (init.signal && init.signal !== externalSignal) upstreamSignals.push(init.signal);

  if (upstreamSignals.some((s) => s.aborted)) {
    const abortErr = new Error("Richiesta annullata.");
    abortErr.name = "AbortError";
    throw abortErr;
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };
  for (const sig of upstreamSignals) {
    sig.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(100, timeoutMs));

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (timedOut) {
      throw new RequestTimeoutError(timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    for (const sig of upstreamSignals) {
      sig.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Bounds any async operation (such as a Firestore write on a stalled offline
 * socket) with a hard timeout so UI state can recover cleanly.
 */
export function withPromiseTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message?: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => {
        reject(new RequestTimeoutError(timeoutMs, message));
      }, Math.max(100, timeoutMs));
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error("Operazione interrotta.");
      abortErr.name = "AbortError";
      reject(abortErr);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error("Operazione interrotta.");
      abortErr.name = "AbortError";
      reject(abortErr);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, Math.max(0, ms));
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
