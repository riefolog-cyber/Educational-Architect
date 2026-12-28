import {
  fetchWithTimeout,
  isTransientProxyStatus,
  parseRetryAfterMs,
  sleepAbortable,
} from "./networkResilience";
import type { RecoveryProgress } from "./recoveryProgress";

/**
 * Chiede il piano di recupero e aspetta che la coda del server lo produca.
 * La richiesta accoda soltanto (jobId immediato): qui si interroga lo stato con
 * attese crescenti, così tutta la classe può chiederlo insieme senza saturare
 * l'IA e senza rubare posti alle correzioni degli elaborati. `onProgress`
 * aggiorna il pulsante con la posizione in coda.
 */
export interface RecoveryPlanRequestOptions {
  baseUrl?: string;
  pollBaseDelayMs?: number;
  maxWaitMs?: number;
}

export async function requestRecoveryPlan(
  payload: Record<string, unknown>,
  onProgress?: (progress: RecoveryProgress) => void,
  signal?: AbortSignal,
  options?: RecoveryPlanRequestOptions
): Promise<string> {
  const baseUrl = String(options?.baseUrl || "").replace(/\/+$/, "");
  const pollBaseDelayMs = typeof options?.pollBaseDelayMs === "number" ? options.pollBaseDelayMs : 900;
  const maxWaitMs = typeof options?.maxWaitMs === "number" ? options.maxWaitMs : 8 * 60 * 1000;
  const deadline = Date.now() + maxWaitMs;
  let attempt = 0;
  let reenqueues = 0;
  let consecutiveNetErrors = 0;
  const MAX_CONSECUTIVE_NET_ERRORS = 6;
  let jobId = "";
  let jobToken = "";

  while (Date.now() < deadline) {
    if (signal?.aborted) {
      throw new DOMException("Richiesta annullata", "AbortError");
    }
    if (!jobId) {
      let response: Response;
      try {
        response = await fetchWithTimeout(
          `${baseUrl}/api/generate-recovery-plan`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
          25_000,
          signal
        );
      } catch (netErr: any) {
        if (netErr?.name === "AbortError" || signal?.aborted) throw netErr;
        if (++consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
          throw netErr || new Error("Connessione interrotta durante l'invio della richiesta del piano. Riprova.");
        }
        await sleepAbortable(Math.min(pollBaseDelayMs * 2 * consecutiveNetErrors, Math.max(4500, pollBaseDelayMs * 4)), signal);
        continue;
      }
      if (isTransientProxyStatus(response.status)) {
        if (++consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
          throw new Error(`Servizio momentaneamente occupato (HTTP ${response.status}). Riprova tra qualche istante.`);
        }
        await sleepAbortable(Math.min(pollBaseDelayMs * 2 * consecutiveNetErrors, Math.max(4500, pollBaseDelayMs * 4)), signal);
        continue;
      }
      consecutiveNetErrors = 0;
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || `Errore di rete (${response.status}).`);
      }
      // Compatibilità con una risposta già pronta (server di una versione precedente).
      if (typeof data?.planHtml === "string" && data.planHtml.trim()) return data.planHtml;
      if (!data?.jobId) throw new Error("Il server non ha accodato la richiesta del piano.");
      // Se lo stesso piano era già in lavorazione il server risponde
      // "processing": in quel caso non c'è nessun posto in coda da mostrare.
      onProgress?.(
        data.status === "processing"
          ? { status: "processing", position: 0 }
          : { status: "queued", position: Math.max(1, Number(data.position) || 1) }
      );
      jobId = String(data.jobId);
      jobToken = String(data.jobToken || "");
      continue;
    }

    const baseDelay =
      consecutiveNetErrors > 0
        ? Math.min(pollBaseDelayMs * 2 * consecutiveNetErrors, Math.max(4500, pollBaseDelayMs * 4))
        : Math.min(pollBaseDelayMs + attempt * Math.round(pollBaseDelayMs * 0.2), Math.max(2500, pollBaseDelayMs * 3));
    await sleepAbortable(baseDelay, signal);
    attempt++;

    const statusUrl = `${baseUrl}/api/evaluate/status/${encodeURIComponent(jobId)}`;
    let statusResponse: Response;
    try {
      statusResponse = await fetchWithTimeout(
        statusUrl,
        { headers: jobToken ? { "x-job-token": jobToken } : undefined },
        15_000,
        signal
      );
    } catch (netErr: any) {
      if (netErr?.name === "AbortError" || signal?.aborted) throw netErr;
      if (++consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw netErr || new Error("Connessione interrotta durante l'attesa del piano. Riprova.");
      }
      continue;
    }

    if (isTransientProxyStatus(statusResponse.status)) {
      if (++consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw new Error(`Servizio momentaneamente non raggiungibile (HTTP ${statusResponse.status}). Riprova.`);
      }
      const retryAfter = statusResponse.status === 429 ? parseRetryAfterMs(statusResponse) : null;
      if (retryAfter) {
        await sleepAbortable(retryAfter, signal);
      }
      continue;
    }
    consecutiveNetErrors = 0;

    if (statusResponse.status === 404) {
      // Server riavviato: il job non esiste più, si riaccoda (max 3 volte).
      if (++reenqueues > 3) {
        throw new Error("Il server si è riavviato più volte: riprova tra qualche minuto.");
      }
      jobId = "";
      jobToken = "";
      continue;
    }
    if (!statusResponse.ok) {
      throw new Error(`Errore di rete durante l'attesa del piano (HTTP ${statusResponse.status}).`);
    }

    const statusData = await statusResponse.json().catch(() => null);
    if (!statusData) {
      if (++consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw new Error("Risposta non valida dal server durante l'attesa del piano.");
      }
      continue;
    }
    if (statusData.status === "pending") {
      onProgress?.({ status: "queued", position: Math.max(1, Number(statusData.position) || 1) });
    } else if (statusData.status === "processing") {
      onProgress?.({ status: "processing", position: 0 });
    }
    if (statusData.status === "failed") {
      throw new Error(statusData.error || "La generazione del piano è fallita.");
    }
    if (statusData.status === "completed") {
      const plan = statusData.result?.planHtml;
      if (typeof plan === "string" && plan.trim()) return plan;
      throw new Error("Il piano generato è vuoto: riprova.");
    }
  }

  throw new Error("L'attesa del piano è troppo lunga: riprova tra un minuto.");
}
