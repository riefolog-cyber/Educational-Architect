import type { LiveSessionSummary, SavedSubmission } from "../types";
import { formatItalianDateTime, parseFlexibleTimestampMs } from "../utils";
import { sanitizeCsvCell } from "./gradebookExport";
import { OFFLINE_RECEIPT_SCHEMA } from "./offlineReceipt";
import { parseExamExpiryMs } from "./examTimeGate";
import { formatSubmissionEmailOrCode } from "./zeroPiiRoster";

export type ArchiveAgePreset =
  | "30d"
  | "90d"
  | "180d"
  | "prev_school_year"
  | "custom_exams";

/**
 * Parses a submission timestamp from Firestore Timestamp, ISO string, numeric ms,
 * or Italian formatted date ("dd/mm/yyyy, hh:mm:ss" or "dd/mm/yyyy hh:mm").
 * Returns 0 when unparseable.
 */
function parseSubmissionTimestampMs(sub: Partial<SavedSubmission>): number {
  return parseFlexibleTimestampMs((sub as any)?.Timestamp);
}

/**
 * Computes the timestamp (ms) of September 1st starting the current Italian school year.
 * Submissions older than this cutoff belong to previous school years.
 */
export function getPreviousSchoolYearCutoffMs(nowMs: number = Date.now()): number {
  const now = new Date(nowMs);
  const year = now.getFullYear();
  const month = now.getMonth(); // 0 = Jan, 8 = Sept
  const schoolYearStartYear = month >= 8 ? year : year - 1;
  return new Date(schoolYearStartYear, 8, 1, 0, 0, 0, 0).getTime();
}

function getArchiveCutoffMs(
  preset: ArchiveAgePreset,
  nowMs: number = Date.now()
): number | null {
  const DAY_MS = 24 * 60 * 60 * 1000;
  if (preset === "30d") return nowMs - 30 * DAY_MS;
  if (preset === "90d") return nowMs - 90 * DAY_MS;
  if (preset === "180d") return nowMs - 180 * DAY_MS;
  if (preset === "prev_school_year") return getPreviousSchoolYearCutoffMs(nowMs);
  return null;
}

export function selectSubmissionsForArchive(
  submissions: SavedSubmission[],
  opts: {
    preset: ArchiveAgePreset;
    selectedExamKeys?: Set<string>;
    getExamKey?: (sub: SavedSubmission) => string;
    nowMs?: number;
  }
): SavedSubmission[] {
  const nowMs = opts.nowMs ?? Date.now();
  if (opts.preset === "custom_exams") {
    const keys = opts.selectedExamKeys ?? new Set<string>();
    if (keys.size === 0 || !opts.getExamKey) return [];
    return submissions.filter((s) => keys.has(opts.getExamKey!(s)));
  }

  const cutoffMs = getArchiveCutoffMs(opts.preset, nowMs);
  if (cutoffMs === null) return [];

  return submissions.filter((s) => {
    const ts = parseSubmissionTimestampMs(s);
    return ts > 0 && ts < cutoffMs;
  });
}

export function selectArchivableSessions(
  sessions: LiveSessionSummary[],
  opts: {
    preset: ArchiveAgePreset;
    selectedPins?: Set<string>;
    nowMs?: number;
  }
): LiveSessionSummary[] {
  const nowMs = opts.nowMs ?? Date.now();
  const cutoffMs = getArchiveCutoffMs(opts.preset, nowMs);

  return sessions.filter((session) => {
    const pin = String(session.pin || "").trim().toUpperCase();
    if (!pin) return false;

    const createdMs = session.createdAt ? Date.parse(String(session.createdAt)) : NaN;
    const expiryAnchorMs = Number.isFinite(createdMs) ? createdMs : nowMs;
    const parsedExpMs = session.expiry ? parseExamExpiryMs(String(session.expiry), expiryAnchorMs) : null;
    const expMs = parsedExpMs !== null ? parsedExpMs : NaN;
    const isExpired = Number.isFinite(expMs) && expMs < nowMs;
    const isClosed = session.active === false || Boolean(session.archived) || isExpired;
    // Never auto-delete currently active, unexpired sessions
    if (!isClosed) return false;

    if (opts.preset === "custom_exams") {
      return Boolean(opts.selectedPins && opts.selectedPins.has(pin));
    }

    if (cutoffMs === null) return false;
    const archivedMs = session.archivedAt ? Date.parse(String(session.archivedAt)) : NaN;
    const refMs = Number.isFinite(archivedMs)
      ? archivedMs
      : Number.isFinite(expMs)
      ? expMs
      : createdMs;
    return Number.isFinite(refMs) && refMs < cutoffMs;
  });
}

export function buildArchiveSummaryCsv(submissions: SavedSubmission[]): string {
  const headers = [
    "ID_Documento",
    "Timestamp",
    "PIN",
    "Titolo_Prova",
    "Tipo",
    "Classe",
    "Studente",
    "Email",
    "Voto",
    "Convalidato",
    "Tab_Switch",
    "Incolla_Bloccati",
    "Schermo_Diviso",
  ];
  const rows = submissions.map((s) => {
    const rawTs = (s as any)?.Timestamp;
    const formattedTs = formatItalianDateTime(
      rawTs,
      "full",
      typeof rawTs === "string" ? rawTs : ""
    );
    return [
      s.id,
      formattedTs,
      s.Pin || "",
      s.Session_Titolo || "",
      s.Tipo || "",
      s.Classe || "",
      s.Nome || "",
      formatSubmissionEmailOrCode(s),
      s.Voto_Suggerito || "",
      s.Convalida_Docente_At ? "Sì" : "No",
      s.AntiCopia_TabSwitch ?? 0,
      s.AntiCopia_IncollaBloccato ?? 0,
      s.AntiCopia_SchermoDiviso ?? 0,
    ];
  });
  const lines = [
    headers.map(sanitizeCsvCell).join(";"),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(";")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

/**
 * Builds a lossless JSON archive payload whose `receipts` entries strictly follow
 * OFFLINE_RECEIPT_SCHEMA so the file can be re-imported 1:1 via "Importa ricevute".
 */
export function buildArchiveJsonPayload(
  submissions: SavedSubmission[],
  meta: {
    teacherEmail: string;
    presetLabel: string;
    exportedAtIso: string;
  }
): string {
  const receipts = submissions.map((s) => {
    const { id, ...rest } = s as SavedSubmission & Record<string, any>;
    const serializedData: Record<string, any> = { ...rest };
    if (serializedData.Timestamp && typeof serializedData.Timestamp.toDate === "function") {
      serializedData.Timestamp = serializedData.Timestamp.toDate().toISOString();
    } else if (
      serializedData.Timestamp &&
      typeof serializedData.Timestamp.seconds === "number"
    ) {
      serializedData.Timestamp = new Date(serializedData.Timestamp.seconds * 1000).toISOString();
    }
    return {
      schema: OFFLINE_RECEIPT_SCHEMA,
      exportedAt: meta.exportedAtIso,
      docId: id,
      submissionData: serializedData,
    };
  });

  return JSON.stringify(
    {
      format: "educational-architect-archive-v1",
      exportedAt: meta.exportedAtIso,
      teacherEmail: meta.teacherEmail,
      scope: meta.presetLabel,
      count: receipts.length,
      receipts,
    },
    null,
    2
  );
}

/**
 * Splits an array into fixed-size chunks for safe Firestore writeBatch operations
 * (Firestore enforces a maximum of 500 writes per batch; default is 350).
 */
export function chunkArray<T>(items: T[], chunkSize = 350): T[][] {
  const safeSize = Math.max(1, Math.min(450, Math.floor(chunkSize)));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

/**
 * Counts how many submissions were delivered on the local calendar day of `nowMs`.
 */
export function countTodaySubmissions(
  submissions: SavedSubmission[],
  nowMs: number = Date.now()
): number {
  const now = new Date(nowMs);
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const endOfDay = startOfDay + 24 * 60 * 60 * 1000;
  let count = 0;
  for (const sub of submissions) {
    const ts = parseSubmissionTimestampMs(sub);
    if (ts >= startOfDay && ts < endOfDay) count++;
  }
  return count;
}
