import { downloadBlobFile } from "../utils";

export const OFFLINE_RECEIPT_SCHEMA = "ea_offline_receipt_v1";

function sanitizeFilenamePart(raw: string): string {
  return (
    String(raw || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "consegna"
  );
}

export interface OfflineSubmissionReceipt {
  schema: typeof OFFLINE_RECEIPT_SCHEMA;
  exportedAt: string;
  docId: string;
  submissionData: Record<string, any>;
}

export interface ParsedReceiptBatch {
  receipts: OfflineSubmissionReceipt[];
  invalidCount: number;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isValidOfflineReceiptDocId(docId: string): boolean {
  return VALID_DOC_ID_RE.test(String(docId || "").trim());
}

/**
 * Normalizes a single submission record into an exportable offline delivery receipt
 * that a student can hand to the teacher (or keep on device) when Firestore quota/network
 * blocks cloud persistence at submission time.
 */
export function buildOfflineSubmissionReceipt(
  docId: string,
  submissionData: Record<string, any>,
  exportedAt = new Date().toISOString()
): OfflineSubmissionReceipt {
  const safeDocId = isValidOfflineReceiptDocId(docId)
    ? docId.trim()
    : `sub_offline_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    schema: OFFLINE_RECEIPT_SCHEMA,
    exportedAt,
    docId: safeDocId,
    submissionData: { ...submissionData },
  };
}

export const MAX_OFFLINE_RECEIPT_JSON_BYTES = 10 * 1024 * 1024; // 10 MB cap (supports full class/year archives)
export const MAX_OFFLINE_RECEIPT_BATCH_ITEMS = 500;

const ALLOWED_STRING_FIELD_LIMITS: Record<string, number> = {
  Timestamp: 64,
  Docente_Email: 200,
  Tipo: 16,
  Pin: 40,
  Session_Id: 128,
  Session_Titolo: 300,
  Nome: 200,
  Email: 200,
  Classe: 40,
  Pseudo_Id: 64,
  Voto_Suggerito: 40,
  Autovalutazione: 2000,
  AntiCopia_InfractionsLog: 100_000,
  Errori_Principali: 100_000,
  Feedback_Generale: 100_000,
  Full_Evaluation: 300_000,
  Risposte_Studente: 250_000,
  Domande_Esame: 600_000,
  Piano_Recupero: 40_000,
  MC_Order: 40_000,
};

const ALLOWED_INT_FIELD_LIMITS: Record<string, number> = {
  PII_Oscurate_Count: 10_000,
  AntiCopia_TabSwitch: 10_000,
  AntiCopia_IncollaBloccato: 10_000,
  AntiCopia_SchermoDiviso: 10_000,
  Oral_Answers_Count: 100,
};

const ALLOWED_NUMBER_FIELDS = new Set(["Punteggio_MC", "Punteggio_FIB"]);
const ALLOWED_BOOL_FIELDS = new Set([
  "Soluzioni_Differite",
  "Piano_Recupero_Abilitato",
  "Zero_PII",
]);

function coerceSingleReceipt(candidate: any): OfflineSubmissionReceipt | null {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;

  // Accept either wrapped receipt format `{ schema, docId, submissionData }`
  // or a legacy pending rescue entry `{ docId, payload, savedAt }`
  const rawDocId = String(candidate.docId || candidate.id || "").trim();
  const rawData =
    candidate.submissionData && typeof candidate.submissionData === "object" && !Array.isArray(candidate.submissionData)
      ? candidate.submissionData
      : candidate.payload && typeof candidate.payload === "object" && !Array.isArray(candidate.payload)
      ? candidate.payload
      : null;

  if (!rawData) return null;

  const email = String(rawData.Email || "").trim().slice(0, 200);
  const tipo = String(rawData.Tipo || "").trim();
  const timestamp = String(rawData.Timestamp || "").trim().slice(0, 64);
  if (!email || (tipo !== "Quiz" && tipo !== "Workbook") || !timestamp) {
    return null;
  }

  const normalizedData: Record<string, any> = {};

  // Strictly copy only allowlisted own properties matching Firestore create rules
  // (blocks prototype-pollution keys and teacher-only validation fields on import).
  for (const key of Object.keys(rawData)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    const val = rawData[key];
    if (val === undefined || val === null) continue;

    if (Object.prototype.hasOwnProperty.call(ALLOWED_STRING_FIELD_LIMITS, key)) {
      const limit = ALLOWED_STRING_FIELD_LIMITS[key];
      if (typeof val === "string") {
        normalizedData[key] = val.slice(0, limit);
      } else if (typeof val === "number" || typeof val === "boolean") {
        normalizedData[key] = String(val).slice(0, limit);
      } else if (typeof val === "object" && (key === "Full_Evaluation" || key === "Risposte_Studente" || key === "Domande_Esame" || key === "MC_Order" || key === "AntiCopia_InfractionsLog")) {
        try {
          normalizedData[key] = JSON.stringify(val).slice(0, limit);
        } catch {
          // Skip unserializable nested object
        }
      }
      continue;
    }

    if (key === "Assigned_Fila") {
      if (val === "A" || val === "B") {
        normalizedData.Assigned_Fila = val;
      }
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(ALLOWED_INT_FIELD_LIMITS, key)) {
      const n = Number(val);
      if (Number.isFinite(n)) {
        normalizedData[key] = Math.max(0, Math.min(ALLOWED_INT_FIELD_LIMITS[key], Math.trunc(n)));
      }
      continue;
    }

    if (ALLOWED_NUMBER_FIELDS.has(key)) {
      const n = Number(val);
      if (Number.isFinite(n) && n >= 0 && n <= 1000) {
        normalizedData[key] = n;
      }
      continue;
    }

    if (ALLOWED_BOOL_FIELDS.has(key)) {
      if (typeof val === "boolean") {
        normalizedData[key] = val;
      }
    }
  }

  const rawClasse = String(rawData.Classe || "").trim().slice(0, 40);
  normalizedData.Email = email;
  normalizedData.Tipo = tipo;
  normalizedData.Timestamp = timestamp;
  // Firestore create rules require Classe.size() >= 2
  normalizedData.Classe = rawClasse.length >= 2 ? rawClasse : "N.D.";
  normalizedData.Voto_Suggerito = String(rawData.Voto_Suggerito ?? "N.V.").trim().slice(0, 40) || "N.V.";

  const docId = isValidOfflineReceiptDocId(rawDocId)
    ? rawDocId
    : `sub_imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const exportedAtRaw = String(candidate.exportedAt || candidate.savedAt || "").trim().slice(0, 64);

  return {
    schema: OFFLINE_RECEIPT_SCHEMA,
    exportedAt: exportedAtRaw || new Date().toISOString(),
    docId,
    submissionData: normalizedData,
  };
}

/**
 * Parses JSON text containing a single offline receipt, an array of receipts,
 * or a bundle `{ receipts: [...] }` and returns validated receipts + invalid count.
 */
export function parseOfflineSubmissionReceipts(rawJsonText: string): ParsedReceiptBatch {
  const raw = String(rawJsonText || "");
  if (raw.length > MAX_OFFLINE_RECEIPT_JSON_BYTES) {
    return { receipts: [], invalidCount: 1 };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { receipts: [], invalidCount: 0 };

  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { receipts: [], invalidCount: 1 };
  }

  const allItems: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.receipts)
    ? parsed.receipts
    : [parsed];

  const truncatedOverflow = Math.max(0, allItems.length - MAX_OFFLINE_RECEIPT_BATCH_ITEMS);
  const items = truncatedOverflow > 0 ? allItems.slice(0, MAX_OFFLINE_RECEIPT_BATCH_ITEMS) : allItems;

  const seenDocIds = new Set<string>();
  const receipts: OfflineSubmissionReceipt[] = [];
  let invalidCount = truncatedOverflow;

  for (const item of items) {
    const coerced = coerceSingleReceipt(item);
    if (!coerced) {
      invalidCount += 1;
      continue;
    }
    if (seenDocIds.has(coerced.docId)) continue;
    seenDocIds.add(coerced.docId);
    receipts.push(coerced);
  }

  return { receipts, invalidCount };
}

/**
 * Triggers a browser download of a student's offline submission receipt `.json` file.
 */
export function downloadOfflineSubmissionReceipt(
  docId: string,
  submissionData: Record<string, any>
): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const receipt = buildOfflineSubmissionReceipt(docId, submissionData);
    const pinPart = sanitizeFilenamePart(String(submissionData.Pin || "VERIFICA"));
    const studentPart = sanitizeFilenamePart(
      String(submissionData.Nome || submissionData.Email || "studente").split("@")[0]
    );
    const filename = `Ricevuta_${pinPart}_${studentPart}.json`;
    downloadBlobFile(JSON.stringify(receipt, null, 2), filename, "application/json;charset=utf-8", 1000);
    return true;
  } catch {
    return false;
  }
}
