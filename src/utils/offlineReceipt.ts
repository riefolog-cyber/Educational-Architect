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

export function isValidOfflineReceiptDocId(docId: string): boolean {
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

  const email = String(rawData.Email || "").trim();
  const tipo = String(rawData.Tipo || "").trim();
  const timestamp = String(rawData.Timestamp || "").trim();
  if (!email || (tipo !== "Quiz" && tipo !== "Workbook") || !timestamp) {
    return null;
  }

  const normalizedData: Record<string, any> = {
    ...rawData,
    Email: email,
    Tipo: tipo,
    Timestamp: timestamp,
    Classe: String(rawData.Classe || "N.D.").trim().slice(0, 40) || "N.D.",
    Voto_Suggerito: String(rawData.Voto_Suggerito ?? "N.V.").slice(0, 40),
  };

  const docId = isValidOfflineReceiptDocId(rawDocId)
    ? rawDocId
    : `sub_imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    schema: OFFLINE_RECEIPT_SCHEMA,
    exportedAt: String(candidate.exportedAt || candidate.savedAt || new Date().toISOString()),
    docId,
    submissionData: normalizedData,
  };
}

/**
 * Parses JSON text containing a single offline receipt, an array of receipts,
 * or a bundle `{ receipts: [...] }` and returns validated receipts + invalid count.
 */
export function parseOfflineSubmissionReceipts(rawJsonText: string): ParsedReceiptBatch {
  const trimmed = String(rawJsonText || "").trim();
  if (!trimmed) return { receipts: [], invalidCount: 0 };

  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { receipts: [], invalidCount: 1 };
  }

  const items: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.receipts)
    ? parsed.receipts
    : [parsed];

  const seenDocIds = new Set<string>();
  const receipts: OfflineSubmissionReceipt[] = [];
  let invalidCount = 0;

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
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    try {
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
    } finally {
      if (link.parentNode) link.parentNode.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return true;
  } catch {
    return false;
  }
}
