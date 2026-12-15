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
 * Parses an HTTP `Retry-After` header (delta-seconds or HTTP-date) from a Response
 * or raw header value and returns a bounded wait duration in milliseconds, or `null`.
 */
export function parseRetryAfterMs(
  source: Response | string | null | undefined,
  maxMs = 15_000
): number | null {
  const raw =
    typeof source === "string"
      ? source
      : source && typeof source === "object" && "headers" in source
        ? source.headers.get("retry-after")
        : null;
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number(trimmed);
    if (!Number.isFinite(secs) || secs <= 0) return null;
    return Math.min(maxMs, Math.max(250, secs * 1000));
  }
  const targetMs = Date.parse(trimmed);
  if (!Number.isFinite(targetMs)) return null;
  const delta = targetMs - Date.now();
  if (delta <= 0) return null;
  return Math.min(maxMs, Math.max(250, delta));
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

/**
 * Performs an authenticated `fetchWithTimeout()` and, on HTTP 401 (e.g. expired
 * 1-hour Firebase ID token), transparently forces a single token refresh and retries.
 */
export async function fetchWithAuthRetry(
  input: RequestInfo | URL,
  init: RequestInit,
  getAuthHeadersFn: (forceRefresh?: boolean) => Promise<Record<string, string>>,
  timeoutMs = 15_000,
  externalSignal?: AbortSignal
): Promise<Response> {
  const toHeaderRecord = (headers?: HeadersInit): Record<string, string> => {
    if (!headers) return {};
    if (headers instanceof Headers) {
      const out: Record<string, string> = {};
      headers.forEach((v, k) => {
        out[k] = v;
      });
      return out;
    }
    if (Array.isArray(headers)) {
      const out: Record<string, string> = {};
      for (const [k, v] of headers) out[k] = v;
      return out;
    }
    return { ...headers };
  };

  const execute = async (forceRefresh: boolean): Promise<Response> => {
    const authHeaders = await getAuthHeadersFn(forceRefresh);
    if (externalSignal?.aborted || init.signal?.aborted) {
      const abortErr = new Error("Richiesta annullata.");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    const mergedHeaders: Record<string, string> = {
      ...toHeaderRecord(init.headers),
      ...authHeaders,
    };
    return fetchWithTimeout(
      input,
      { ...init, headers: mergedHeaders },
      timeoutMs,
      externalSignal
    );
  };

  let resp = await execute(false);
  if (resp.status === 401 && !externalSignal?.aborted && !init.signal?.aborted) {
    resp = await execute(true);
  }
  return resp;
}

export interface StudentRelayRetryOptions {
  getHeaders: (forceRefresh: boolean) => Promise<Record<string, string>>;
  canRefreshAuth?: boolean;
  hasSessionToken?: () => boolean;
  clearSessionToken?: () => void;
  forceInitialRefresh?: boolean;
  timeoutMs?: number;
  externalSignal?: AbortSignal;
}

/**
 * Performs a student relay `fetchWithTimeout()` with unified self-healing:
 *  - HTTP 401 (expired Firebase ID token on long exams): refreshes token once
 *    when `canRefreshAuth` is true.
 *  - HTTP 403 (stale `studentSessionToken` after server restart/secret rotation):
 *    clears the stored token once and retries cleanly.
 */
export async function fetchWithStudentRelayRetry(
  input: RequestInfo | URL,
  init: Omit<RequestInit, "headers"> = {},
  options: StudentRelayRetryOptions
): Promise<Response> {
  const {
    getHeaders,
    canRefreshAuth = true,
    hasSessionToken,
    clearSessionToken,
    forceInitialRefresh = false,
    timeoutMs = 15_000,
    externalSignal,
  } = options;

  const isAborted = () => Boolean(externalSignal?.aborted || init.signal?.aborted);

  const execute = async (forceRefresh: boolean): Promise<Response> => {
    const relayHeaders = await getHeaders(forceRefresh);
    if (isAborted()) {
      const abortErr = new Error("Richiesta annullata.");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    return fetchWithTimeout(
      input,
      { ...init, headers: relayHeaders },
      timeoutMs,
      externalSignal
    );
  };

  let resp = await execute(forceInitialRefresh);
  if (resp.status === 401 && !forceInitialRefresh && canRefreshAuth && !isAborted()) {
    resp = await execute(true);
  }
  if (resp.status === 403 && hasSessionToken?.() && !isAborted()) {
    clearSessionToken?.();
    resp = await execute(false);
  }
  return resp;
}

