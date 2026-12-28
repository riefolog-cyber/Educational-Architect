import { getAuthHeaders } from "../firebaseAuth";
import {
  fetchWithAuthRetry,
  fetchWithTimeout,
  isTransientProxyStatus,
  parseRetryAfterMs,
  sleepAbortable,
} from "./networkResilience";

/**
 * Re-runs the real AI evaluation through the same queue used by students.
 * Teacher recalculation must never invent a grade: it waits for the AI verdict
 * and returns the evaluation object produced by the server.
 */
export interface AiReevaluationOptions {
  baseUrl?: string;
  authHeadersProvider?: (forceRefresh?: boolean) => Promise<Record<string, string>>;
  pollBaseDelayMs?: number;
  enqueueRetryDelayMs?: number;
  maxWaitMs?: number;
}

export async function requestAiReevaluation(
  payload: any,
  onQueueProgress?: (info: { status: "pending" | "processing"; position?: number }) => void,
  signal?: AbortSignal,
  options?: AiReevaluationOptions
): Promise<any> {
  const baseUrl = String(options?.baseUrl || "").replace(/\/+$/, "");
  const authProvider = options?.authHeadersProvider || getAuthHeaders;
  const pollBaseDelayMs = typeof options?.pollBaseDelayMs === "number" ? options.pollBaseDelayMs : 800;
  const enqueueRetryDelayMs =
    typeof options?.enqueueRetryDelayMs === "number" ? options.enqueueRetryDelayMs : 1200;

  const throwIfAborted = () => {
    if (signal?.aborted) {
      const err = new Error("Ricalcolo interrotto.");
      err.name = "AbortError";
      throw err;
    }
  };
  const sleepWithSignal = (ms: number) => sleepAbortable(ms, signal);

  throwIfAborted();

  const ENQUEUE_TIMEOUT_MS = 40_000;
  const MAX_ENQUEUE_ATTEMPTS = 3;
  const MAX_REENQUEUES = 4;

  const enqueueOnce = async () => {
    throwIfAborted();

    let enqueueResp: Response | null = null;
    let lastEnqueueErr: any = null;
    const enqueueBody = JSON.stringify({ ...payload, preferInline: true });

    for (let attempt = 1; attempt <= MAX_ENQUEUE_ATTEMPTS; attempt++) {
      throwIfAborted();
      if (attempt > 1) {
        await sleepWithSignal(enqueueRetryDelayMs * attempt);
      }
      try {
        const resp = await fetchWithAuthRetry(
          `${baseUrl}/api/evaluate/enqueue`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: enqueueBody,
          },
          authProvider,
          ENQUEUE_TIMEOUT_MS,
          signal
        );
        if (isTransientProxyStatus(resp.status) && attempt < MAX_ENQUEUE_ATTEMPTS) {
          lastEnqueueErr = new Error(`Server temporaneamente occupato (HTTP ${resp.status}).`);
          continue;
        }
        enqueueResp = resp;
        break;
      } catch (err: any) {
        if (err?.name === "AbortError" || signal?.aborted) throw err;
        lastEnqueueErr = err;
        if (attempt >= MAX_ENQUEUE_ATTEMPTS) throw err;
      }
    }
    if (!enqueueResp) {
      throw lastEnqueueErr || new Error("Impossibile accodare il ricalcolo sul server.");
    }

    const enqueueRaw = await enqueueResp.text();
    let enqueueData: any = {};
    try {
      enqueueData = enqueueRaw ? JSON.parse(enqueueRaw) : {};
    } catch {}

    if (!enqueueResp.ok) {
      throw new Error(enqueueData?.error || `Errore di rete durante l'accodamento (HTTP ${enqueueResp.status}).`);
    }
    if (enqueueData?.status === "failed") {
      throw new Error(enqueueData?.error || "La correzione IA è fallita sul server.");
    }
    return enqueueData;
  };

  let enqueueData = await enqueueOnce();
  if (enqueueData?.status === "completed") {
    if (!enqueueData.evaluation) {
      throw new Error("Il server non ha restituito la valutazione IA.");
    }
    return enqueueData.evaluation;
  }

  let jobId = enqueueData?.jobId;
  let jobToken = String(enqueueData?.jobToken || "");
  if (!jobId) {
    throw new Error("Il server non ha restituito un identificativo della correzione IA.");
  }

  onQueueProgress?.({
    status: enqueueData?.status === "processing" ? "processing" : "pending",
    position: Number(enqueueData?.position) || undefined,
  });

  const maxWaitMs = typeof options?.maxWaitMs === "number" ? options.maxWaitMs : 10 * 60 * 1000;
  const POLL_TIMEOUT_MS = 15_000;
  const MAX_CONSECUTIVE_NET_ERRORS = 8;
  const startedAt = Date.now();
  let attempt = 0;
  let consecutiveNetErrors = 0;
  let reenqueues = 0;

  while (Date.now() - startedAt < maxWaitMs) {
    throwIfAborted();
    if (attempt > 0) {
      const baseDelay =
        consecutiveNetErrors > 0
          ? Math.min(pollBaseDelayMs * 2 * consecutiveNetErrors, Math.max(4500, pollBaseDelayMs * 4))
          : Math.min(pollBaseDelayMs + attempt * Math.round(pollBaseDelayMs * 0.2), Math.max(3000, pollBaseDelayMs * 4));
      await sleepWithSignal(baseDelay + Math.random() * Math.min(300, pollBaseDelayMs));
    }
    attempt++;

    const statusUrl = `${baseUrl}/api/evaluate/status/${encodeURIComponent(jobId)}`;

    let statusResp: Response;
    try {
      statusResp = await fetchWithTimeout(
        statusUrl,
        { headers: jobToken ? { "x-job-token": jobToken } : undefined },
        POLL_TIMEOUT_MS,
        signal
      );
    } catch (err: any) {
      if (err?.name === "AbortError" || signal?.aborted) throw err;
      consecutiveNetErrors++;
      if (consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw err || new Error("Errore di rete prolungato durante la verifica della correzione IA.");
      }
      continue;
    }

    if (isTransientProxyStatus(statusResp.status)) {
      consecutiveNetErrors++;
      if (consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw new Error(`Servizio temporaneamente non raggiungibile (HTTP ${statusResp.status}). Riprova tra qualche istante.`);
      }
      const retryAfter = statusResp.status === 429 ? parseRetryAfterMs(statusResp) : null;
      if (retryAfter) {
        await sleepWithSignal(retryAfter);
      }
      continue;
    }

    consecutiveNetErrors = 0;

    if (statusResp.status === 404) {
      if (reenqueues < MAX_REENQUEUES) {
        reenqueues++;
        await sleepWithSignal(Math.min(1000, pollBaseDelayMs) * reenqueues);
        enqueueData = await enqueueOnce();
        if (enqueueData?.status === "completed") {
          if (!enqueueData.evaluation) {
            throw new Error("Il server non ha restituito la valutazione IA.");
          }
          return enqueueData.evaluation;
        }
        if (enqueueData?.jobId) {
          jobId = enqueueData.jobId;
          jobToken = String(enqueueData.jobToken || "");
          attempt = 0;
          continue;
        }
      }
      throw new Error("La sessione di correzione IA è scaduta o il server è stato riavviato. Riprova.");
    }
    if (!statusResp.ok) {
      throw new Error(`Errore di rete durante la verifica della correzione (HTTP ${statusResp.status}).`);
    }

    let statusData: any;
    try {
      statusData = await statusResp.json();
    } catch {
      consecutiveNetErrors++;
      if (consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw new Error("Risposta non valida dal server durante il ricalcolo. Riprova.");
      }
      continue;
    }

    if (statusData.status === "pending" || statusData.status === "processing") {
      onQueueProgress?.({
        status: statusData.status,
        position: typeof statusData.position === "number" ? statusData.position : undefined,
      });
    }
    if (statusData.status === "completed") {
      if (!statusData.evaluation) {
        throw new Error("Il server non ha restituito la valutazione IA.");
      }
      return statusData.evaluation;
    }
    if (statusData.status === "failed") {
      throw new Error(statusData.error || "La correzione IA è fallita sul server.");
    }
  }

  throw new Error("Tempo di attesa per la correzione IA scaduto. Riprova tra qualche minuto.");
}
