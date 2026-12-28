import { doc, setDoc } from "firebase/firestore";
import {
  dbFirestore,
  getAuthHeaders,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
} from "../firebase";
import {
  MAX_OFFLINE_RECEIPT_JSON_BYTES,
  parseOfflineSubmissionReceipts,
} from "./offlineReceipt";
import { fetchWithAuthRetry, withPromiseTimeout } from "./networkResilience";
import type { SavedSubmission } from "../types";

export interface ImportOfflineReceiptsParams {
  files: FileList;
  userEmail: string;
  onMerged: (newlyMerged: SavedSubmission[]) => void;
  onQuotaBanner: (message: string) => void;
  showNotify: (type: "success" | "error", message: string, durationMs?: number) => void;
}

export async function importOfflineReceiptsOnDemand(
  params: ImportOfflineReceiptsParams
): Promise<void> {
  const { files, userEmail, onMerged, onQuotaBanner, showNotify } = params;
  let importedCount = 0;
  let alreadyPresentCount = 0;
  let invalidCount = 0;
  let quotaStopped = false;
  const newlyMerged: SavedSubmission[] = [];

  const fileList: File[] = Array.from<File>(files).slice(0, 50);
  for (const file of fileList) {
    if (quotaStopped) break;
    if (file.size > MAX_OFFLINE_RECEIPT_JSON_BYTES) {
      invalidCount += 1;
      continue;
    }
    const text = await file.text().catch(() => "");
    const parsed = parseOfflineSubmissionReceipts(text);
    invalidCount += parsed.invalidCount;

    for (const receipt of parsed.receipts) {
      const payload: Record<string, any> = {
        ...receipt.submissionData,
        Docente_Email: String(receipt.submissionData.Docente_Email || userEmail || "").trim(),
      };
      let savedOk = false;
      let existed = false;

      if (dbFirestore) {
        try {
          const ref = doc(dbFirestore, "valutazioni", receipt.docId);
          await withPromiseTimeout(setDoc(ref, payload), 10_000, "Timeout importazione ricevuta.");
          savedOk = true;
        } catch (fsErr: any) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            quotaStopped = true;
            noteClientFirestoreQuotaExceeded();
            onQuotaBanner(
              "Quota giornaliera gratuita Firestore esaurita: impossibile importare le ricevute sul Cloud oggi. Riprova domani dopo il reset della quota."
            );
            break;
          }
          // Fall through to /api/submissions/save which distinguishes HTTP 409 (alreadyExists) vs real error
        }
      }

      if (!savedOk && !existed && !quotaStopped) {
        try {
          const resp = await fetchWithAuthRetry(
            "/api/submissions/save",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ docId: receipt.docId, submissionData: payload }),
            },
            getAuthHeaders,
            12_000
          );
          if (resp.status === 429) {
            quotaStopped = true;
            noteClientFirestoreQuotaExceeded();
            onQuotaBanner(
              "Quota giornaliera gratuita Firestore esaurita: impossibile importare le ricevute sul Cloud oggi. Riprova domani dopo il reset della quota."
            );
            break;
          }
          if (resp.ok) {
            const body = await resp.json().catch(() => ({}));
            if (body?.alreadyExists) existed = true;
            else savedOk = true;
          }
        } catch {}
      }

      if (savedOk) {
        importedCount += 1;
        newlyMerged.push({ id: receipt.docId, ...payload } as SavedSubmission);
      } else if (existed) {
        alreadyPresentCount += 1;
        newlyMerged.push({ id: receipt.docId, ...payload } as SavedSubmission);
      } else if (!quotaStopped) {
        invalidCount += 1;
      }
    }
  }

  if (newlyMerged.length > 0) {
    onMerged(newlyMerged);
  }

  if (quotaStopped) {
    showNotify(
      "error",
      importedCount > 0
        ? `Importate ${importedCount} ricevute prima del blocco quota giornaliera Firestore. Riprova domani per le restanti.`
        : "Quota giornaliera Firestore esaurita: conserva i file .json delle ricevute e importali domani dopo il reset.",
      6500
    );
  } else if (importedCount > 0 || alreadyPresentCount > 0) {
    const parts: string[] = [];
    if (importedCount > 0) parts.push(`${importedCount} importate nel registro`);
    if (alreadyPresentCount > 0) parts.push(`${alreadyPresentCount} già presenti`);
    if (invalidCount > 0) parts.push(`${invalidCount} non valide`);
    showNotify("success", `Ricevute offline: ${parts.join(", ")}.`, 5500);
  } else {
    showNotify(
      "error",
      "Nessuna ricevuta consegna valida trovata nei file selezionati.",
      4500
    );
  }
}
