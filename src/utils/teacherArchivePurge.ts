import { deleteDoc, doc, writeBatch } from "firebase/firestore";
import {
  dbFirestore,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
  OperationType,
  reportFirestoreError,
} from "../firebase";
import { chunkArray } from "./archiveCleanup";

export interface PurgeArchivedDataParams {
  submissionIds: string[];
  sessionPins: string[];
  onProgress: (done: number, total: number) => void;
  onSubmissionsDeleted: (idSet: Set<string>) => void;
  onSessionsDeleted: (pinSet: Set<string>) => void;
  onQuotaExceeded: () => void;
  showNotify: (type: "success" | "error", message: string, durationMs?: number) => void;
}

export async function purgeArchivedDataOnDemand(
  params: PurgeArchivedDataParams
): Promise<{ deletedSubmissions: number; deletedSessions: number }> {
  const {
    submissionIds,
    sessionPins,
    onProgress,
    onSubmissionsDeleted,
    onSessionsDeleted,
    onQuotaExceeded,
    showNotify,
  } = params;

  if (!dbFirestore) {
    throw new Error("Database scolastico non disponibile.");
  }

  const totalOps = submissionIds.length + sessionPins.length;
  let completed = 0;
  let deletedSubmissions = 0;
  let deletedSessions = 0;

  try {
    const subChunks = chunkArray(submissionIds, 350);
    for (const chunk of subChunks) {
      const batch = writeBatch(dbFirestore);
      for (const id of chunk) {
        batch.delete(doc(dbFirestore, "valutazioni", id));
      }
      await batch.commit();
      deletedSubmissions += chunk.length;
      completed += chunk.length;
      onProgress(completed, totalOps);
    }

    if (deletedSubmissions > 0) {
      onSubmissionsDeleted(new Set(submissionIds));
    }

    for (const rawPin of sessionPins) {
      const cleanPin = String(rawPin || "").trim().toUpperCase();
      if (!cleanPin) continue;
      await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin, "payload", "exam")).catch(() => {});
      await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin));
      deletedSessions += 1;
      completed += 1;
      onProgress(completed, totalOps);
    }

    if (deletedSessions > 0) {
      onSessionsDeleted(new Set(sessionPins.map((p) => String(p || "").trim().toUpperCase())));
    }

    showNotify(
      "success",
      `✅ Archivio completato: rimosse ${deletedSubmissions} consegne e ${deletedSessions} sessioni chiuse dal Cloud.`,
      5500
    );
    return { deletedSubmissions, deletedSessions };
  } catch (e: any) {
    reportFirestoreError(e, OperationType.DELETE, "valutazioni/archive_purge");
    if (isFirestoreQuotaExceededError(e)) {
      noteClientFirestoreQuotaExceeded();
      onQuotaExceeded();
      throw new Error(
        "Quota giornaliera Firestore esaurita: il backup ZIP è comunque al sicuro sul dispositivo, riprova la pulizia dopo il reset."
      );
    }
    throw e;
  }
}
