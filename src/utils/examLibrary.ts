/**
 * Personal exam library with real-time cross-device Cloud Firestore persistence
 * (collection 'exam_library') and offline local browser cache.
 *
 * Scoped to the teacher's email + configured school aliases so exams saved on
 * one device (PC, tablet, phone) appear immediately on every other device.
 */

import { downloadBlobFile } from "../utils";
import {
  dbFirestore,
  handleFirestoreError,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
  OperationType,
} from "../firebase";
import { collection, getDocs, doc, getDoc, setDoc, deleteDoc, query, limit } from "firebase/firestore";
import { sanitizeFibQuestion } from "./examStructureRepair";
import { formatItalianDateTime, isWorkbookExamData } from "../utils";
import { withPromiseTimeout } from "./networkResilience";

export type LibraryExamType = "Quiz" | "Workbook";

export interface ExamLibraryItem {
  id: string;
  teacherEmail: string;
  title: string;
  examType: LibraryExamType;
  /** Full exam JSON (same schema as the teacher editor), or "{}" when stored in external body doc and not yet fetched. */
  examJson: string;
  /** True when the full examJson is stored in exam_library/{id}/body/content to keep index reads tiny. */
  hasExternalBody?: boolean;
  /** Origin label: "Generatore IA", "Editor", "Editor + IA", "Google Moduli", "Backup importato". */
  source: string;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
  /** True when confirmed written/read from Cloud Firestore; false if awaiting upload. */
  syncedToCloud?: boolean;
  /** Hidden duplicate Cloud/local doc IDs collapsed under this title so deletion purges every copy. */
  duplicateCloudIds?: string[];
}

export interface NewLibraryExam {
  teacherEmail: string;
  title: string;
  examType: LibraryExamType;
  examJson: string;
  source: string;
  questionCount: number;
}

export interface SaveLibraryResult {
  id: string;
  syncedToCloud: boolean;
  cloudError?: string;
}

export interface DeleteLibraryResult {
  deletedFromCloud: boolean;
  cloudError?: string;
}

/** Alias groups belonging to the same physical teacher across personal/school logins. */
const TEACHER_ALIAS_GROUPS: string[][] = [
  ["riefolog@gmail.com", "riefolo.giovanni@ferrarisfermiclass.it"],
];

function normalizeEmail(email: unknown): string {
  return String(email || "").toLowerCase().trim();
}

function getTeacherAliasEmails(teacherEmail: string): string[] {
  const norm = normalizeEmail(teacherEmail) || "anon";
  for (const group of TEACHER_ALIAS_GROUPS) {
    if (group.includes(norm)) {
      return [...group];
    }
  }
  return [norm];
}

function isPrimaryTeacherGroup(normEmail: string): boolean {
  return TEACHER_ALIAS_GROUPS.some((group) => group.includes(normEmail));
}

/**
 * Checks if two teacher emails belong to the same teacher (exact match, case-insensitive,
 * or same school/personal alias group). Also recovers legacy unattributed cloud docs for
 * primary teacher / sandbox accounts.
 */
export function belongsToTeacherEmail(docEmail: unknown, currentEmail: string): boolean {
  const normCurrent = normalizeEmail(currentEmail) || "anon";
  const normDoc = normalizeEmail(docEmail);
  const scope = getTeacherAliasEmails(normCurrent);

  if (normDoc && scope.includes(normDoc)) return true;

  // Legacy cloud docs saved without email, as "anon", or in sandbox mode
  // belong to the teacher alias group / sandbox user so nothing already in Cloud is lost.
  const isLegacyUnowned =
    !normDoc ||
    normDoc === "anon" ||
    normDoc === "docente" ||
    normDoc === "docente_sandbox@scuola.it";

  if (isLegacyUnowned && (isPrimaryTeacherGroup(normCurrent) || normCurrent === "docente_sandbox@scuola.it" || normCurrent === "anon")) {
    return true;
  }

  return false;
}

function canonicalScopeKey(teacherEmail: string): string {
  const aliases = getTeacherAliasEmails(teacherEmail);
  return aliases[0] || "anon";
}

const keyFor = (emailKey: string) =>
  `exam_library_${(emailKey || "anon").toLowerCase().trim()}`;

const deletedKeyFor = (teacherEmail: string) =>
  `exam_library_deleted_${canonicalScopeKey(teacherEmail)}`;

const deletedTitlesKeyFor = (teacherEmail: string) =>
  `exam_library_deleted_titles_${canonicalScopeKey(teacherEmail)}`;

const DELETED_TITLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function readDeletedIds(teacherEmail: string): Set<string> {
  try {
    const raw = localStorage.getItem(deletedKeyFor(teacherEmail));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeDeletedIds(teacherEmail: string, ids: Set<string>): void {
  try {
    if (ids.size === 0) {
      localStorage.removeItem(deletedKeyFor(teacherEmail));
    } else {
      localStorage.setItem(deletedKeyFor(teacherEmail), JSON.stringify(Array.from(ids)));
    }
  } catch {}
}

function addDeletedIds(teacherEmail: string, ids: Iterable<string>): void {
  const set = readDeletedIds(teacherEmail);
  for (const id of ids) {
    if (id) set.add(String(id));
  }
  writeDeletedIds(teacherEmail, set);
}

function removeDeletedId(teacherEmail: string, id: string): void {
  const set = readDeletedIds(teacherEmail);
  if (set.delete(id)) {
    writeDeletedIds(teacherEmail, set);
  }
}

function readDeletedTitles(teacherEmail: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(deletedTitlesKeyFor(teacherEmail));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    let pruned = false;
    for (const [titleKey, ts] of Object.entries(parsed)) {
      const n = Number(ts);
      if (titleKey && Number.isFinite(n) && now - n <= DELETED_TITLE_TTL_MS) {
        cleaned[titleKey] = n;
      } else {
        pruned = true;
      }
    }
    if (pruned) {
      writeDeletedTitles(teacherEmail, cleaned);
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeDeletedTitles(teacherEmail: string, titles: Record<string, number>): void {
  try {
    const keys = Object.keys(titles);
    if (keys.length === 0) {
      localStorage.removeItem(deletedTitlesKeyFor(teacherEmail));
    } else {
      localStorage.setItem(deletedTitlesKeyFor(teacherEmail), JSON.stringify(titles));
    }
  } catch {}
}

function addDeletedTitle(teacherEmail: string, title: string, nowMs = Date.now()): void {
  const cleanT = cleanExamTitle(title);
  if (!cleanT) return;
  const map = readDeletedTitles(teacherEmail);
  map[cleanT] = Math.max(nowMs, map[cleanT] || 0);
  writeDeletedTitles(teacherEmail, map);
}

function removeDeletedTitle(teacherEmail: string, title: string): void {
  const cleanT = cleanExamTitle(title);
  if (!cleanT) return;
  const map = readDeletedTitles(teacherEmail);
  if (cleanT in map) {
    delete map[cleanT];
    writeDeletedTitles(teacherEmail, map);
  }
}

export function isDeletedByTitleTombstone(
  title: string | undefined,
  updatedAtIso: string | undefined,
  deletedTitles: Readonly<Record<string, number>>
): boolean {
  const cleanT = cleanExamTitle(title || "");
  if (!cleanT) return false;
  const tombMs = deletedTitles[cleanT];
  if (!Number.isFinite(tombMs)) return false;
  const docMs = Date.parse(String(updatedAtIso || ""));
  if (!Number.isFinite(docMs)) return true;
  return docMs <= tombMs + 2000;
}

function isPermissionDeniedError(err: any): boolean {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return code.includes("permission-denied") || msg.includes("missing or insufficient permissions");
}

function normalizeLibrarySource(rawSource: unknown): string {
  const s = String(rawSource || "Editor").trim();
  if (!s || s === "Cloud Firestore") return "Salvata nel Cloud";
  if (s.startsWith("Sessione Cloud")) return "Salvata nel Cloud";
  return s;
}

/**
 * Automatically cleans workbook fill-in-the-blank sentences in exam JSON.
 * Replaces bracketed solution words (e.g. "[autodeterminazione]") with "________"
 * and ensures the omitted term is preserved as the correct answer.
 */
export function sanitizeWorkbookExamJson(rawJson: string): string {
  try {
    const obj = JSON.parse(rawJson);
    let changed = false;
    if (obj && Array.isArray(obj.fillInTheBlank)) {
      for (const fib of obj.fillInTheBlank) {
        if (sanitizeFibQuestion(fib)) changed = true;
      }
    }
    if (obj && Array.isArray(obj.sections)) {
      for (const sec of obj.sections) {
        if (Array.isArray(sec?.fillInTheBlank)) {
          for (const fib of sec.fillInTheBlank) {
            if (sanitizeFibQuestion(fib)) changed = true;
          }
        }
      }
    }
    return changed ? JSON.stringify(obj, null, 2) : rawJson;
  } catch {
    return rawJson;
  }
}

function cleanExamTitle(t: string): string {
  return (t || "")
    .replace(/\s*\(PIN\s*[^)]+\)$/i, "")
    .replace(/\s*-\s*PIN\s*[^)]+$/i, "")
    .trim()
    .toLowerCase();
}

/**
 * Counts all answerable questions in any exam structure:
 * - Quiz: multipleChoice, openEnded, reflectionQuestions, generic questions/domande
 * - Workbook: fillInTheBlank, reflectionQuestions, multipleChoice, openEnded inside sections or at root
 */
export function countLibraryQuestions(examObj: any): { type: LibraryExamType; count: number } {
  if (!examObj || typeof examObj !== "object") {
    return { type: "Quiz", count: 0 };
  }

  let totalCount = 0;
  const isWorkbook = isWorkbookExamData(examObj);
  const hasSections = Array.isArray(examObj.sections) && examObj.sections.length > 0;

  if (hasSections) {
    for (const s of examObj.sections) {
      if (!s) continue;
      if (Array.isArray(s.fillInTheBlank)) totalCount += s.fillInTheBlank.length;
      if (Array.isArray(s.reflectionQuestions)) totalCount += s.reflectionQuestions.length;
      if (Array.isArray(s.multipleChoice)) totalCount += s.multipleChoice.length;
      if (Array.isArray(s.openEnded)) totalCount += s.openEnded.length;
      if (Array.isArray(s.questions)) totalCount += s.questions.length;
      if (Array.isArray(s.domande)) totalCount += s.domande.length;
    }
  }

  const mc = Array.isArray(examObj.multipleChoice) ? examObj.multipleChoice.length : 0;
  const fibRoot = Array.isArray(examObj.fillInTheBlank) ? examObj.fillInTheBlank.length : 0;
  const oe = Array.isArray(examObj.openEnded) ? examObj.openEnded.length : 0;
  const rq = Array.isArray(examObj.reflectionQuestions) ? examObj.reflectionQuestions.length : 0;
  const generic = Array.isArray(examObj.questions)
    ? examObj.questions.length
    : Array.isArray(examObj.domande)
    ? examObj.domande.length
    : 0;

  totalCount += mc + fibRoot + oe + rq + (mc === 0 && oe === 0 ? generic : 0);

  return {
    type: isWorkbook ? "Workbook" : "Quiz",
    count: totalCount,
  };
}

function getLocalStorageBuckets(teacherEmail: string): string[] {
  const norm = normalizeEmail(teacherEmail) || "anon";
  const buckets = new Set<string>(getTeacherAliasEmails(norm));
  if (isPrimaryTeacherGroup(norm) || norm === "docente_sandbox@scuola.it" || norm === "anon") {
    buckets.add("docente_sandbox@scuola.it");
    buckets.add("anon");
  }
  return Array.from(buckets);
}

function readLocalAll(teacherEmail: string): ExamLibraryItem[] {
  const normEmail = normalizeEmail(teacherEmail) || "anon";
  const deletedIds = readDeletedIds(normEmail);
  const deletedTitles = readDeletedTitles(normEmail);
  const items: ExamLibraryItem[] = [];
  const seenIds = new Set<string>();

  for (const bucket of getLocalStorageBuckets(normEmail)) {
    try {
      const raw = localStorage.getItem(keyFor(bucket));
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;

      for (const item of parsed) {
        if (!item || !item.id || seenIds.has(item.id) || deletedIds.has(item.id)) continue;
        if (isDeletedByTitleTombstone(item.title, item.updatedAt, deletedTitles)) continue;
        if (item.teacherEmail && !belongsToTeacherEmail(item.teacherEmail, normEmail)) continue;
        seenIds.add(item.id);
        const cleanedJson = item.examJson ? sanitizeWorkbookExamJson(item.examJson) : item.examJson;
        items.push({
          ...item,
          source: normalizeLibrarySource(item.source),
          examJson: cleanedJson,
        });
      }
    } catch {}
  }

  return items;
}

function writeLocalAll(teacherEmail: string, items: ExamLibraryItem[]): void {
  try {
    const norm = normalizeEmail(teacherEmail) || "anon";
    const scopeKey = canonicalScopeKey(norm);
    localStorage.setItem(keyFor(scopeKey), JSON.stringify(items));
    // Clear redundant alias/sandbox buckets so deleted exams can never resurface from stale local copies
    for (const bucket of getLocalStorageBuckets(norm)) {
      if (bucket !== scopeKey) {
        try {
          localStorage.removeItem(keyFor(bucket));
        } catch {}
      }
    }
  } catch (e: any) {
    if (e?.name === "QuotaExceededError") {
      console.warn("[examLibrary] Quota localStorage esaurita, continua con Cloud Firestore.");
    }
  }
}

function hasRealExamJsonBody(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  return trimmed.length > 2 && trimmed !== "{}";
}

function firestoreDocToItem(id: string, data: any, fallbackEmail: string): ExamLibraryItem | null {
  if (!data || typeof data !== "object") return null;
  const isExternal = data.hasExternalBody === true;
  const rawJson = typeof data.examJson === "string" ? data.examJson : "";
  if (!isExternal && !rawJson.trim()) return null;

  let questionCount = Number(data.questionCount) || 0;
  if (!questionCount && hasRealExamJsonBody(rawJson)) {
    try {
      const parsed = JSON.parse(rawJson);
      questionCount = countLibraryQuestions(parsed).count;
    } catch {}
  }

  return {
    id,
    teacherEmail: normalizeEmail(data.teacherEmail) || normalizeEmail(fallbackEmail) || "anon",
    title: String(data.title || "Verifica salvata"),
    examType: data.examType === "Workbook" ? "Workbook" : "Quiz",
    examJson: hasRealExamJsonBody(rawJson) ? sanitizeWorkbookExamJson(rawJson) : "{}",
    ...(isExternal ? { hasExternalBody: true } : {}),
    source: normalizeLibrarySource(data.source),
    questionCount,
    createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
    updatedAt: data.updatedAt || data.createdAt || new Date().toISOString(),
    syncedToCloud: true,
  };
}

export function deduplicateAndSort(items: ExamLibraryItem[]): ExamLibraryItem[] {
  const titleMap = new Map<string, ExamLibraryItem>();
  for (const rawItem of items) {
    const item: ExamLibraryItem = { ...rawItem };
    const cleanT = cleanExamTitle(item.title);
    if (!cleanT) {
      titleMap.set(item.id, item);
      continue;
    }

    const prev = titleMap.get(cleanT);
    if (!prev) {
      titleMap.set(cleanT, item);
      continue;
    }

    const timeCmp = String(item.updatedAt || "").localeCompare(String(prev.updatedAt || ""));
    const itemWins =
      timeCmp > 0 ||
      (timeCmp === 0 && item.syncedToCloud && !prev.syncedToCloud) ||
      (timeCmp === 0 && item.questionCount > prev.questionCount);

    const winner = itemWins ? item : prev;
    const loser = itemWins ? prev : item;
    const dupSet = new Set<string>([
      ...(winner.duplicateCloudIds || []),
      ...(loser.duplicateCloudIds || []),
    ]);
    if (loser.id && loser.id !== winner.id) {
      dupSet.add(loser.id);
    }
    if (dupSet.size > 0) {
      winner.duplicateCloudIds = Array.from(dupSet);
    }
    titleMap.set(cleanT, winner);
  }

  const finalItems = Array.from(titleMap.values());
  finalItems.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
  return finalItems;
}

function clampNonNegativeInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (Number.isFinite(n) && n >= 0) return Math.round(n);
  const fb = Number(fallback);
  return Number.isFinite(fb) && fb >= 0 ? Math.round(fb) : 0;
}

function buildFirestorePayload(item: ExamLibraryItem, options?: { externalBody?: boolean }) {
  const safeTitle = String(item.title || "Verifica salvata").trim().slice(0, 300) || "Verifica salvata";
  const safeSource = normalizeLibrarySource(item.source).slice(0, 120) || "Editor";
  const useExternal = Boolean(options?.externalBody);
  return {
    id: String(item.id),
    teacherEmail: normalizeEmail(item.teacherEmail) || "anon",
    title: safeTitle,
    examType: item.examType === "Workbook" ? "Workbook" : "Quiz",
    examJson: useExternal ? "{}" : String(item.examJson || "{}"),
    hasExternalBody: useExternal,
    source: safeSource,
    questionCount: clampNonNegativeInt(item.questionCount, 0),
    createdAt: String(item.createdAt || new Date().toISOString()),
    updatedAt: String(item.updatedAt || new Date().toISOString()),
  };
}

function buildFirestoreBodyPayload(item: ExamLibraryItem) {
  return {
    id: String(item.id),
    teacherEmail: normalizeEmail(item.teacherEmail) || "anon",
    examJson: String(item.examJson || "{}"),
    updatedAt: String(item.updatedAt || new Date().toISOString()),
  };
}

/**
 * Reads cached library items from localStorage immediately (0 Firestore reads).
 */
export function readLocalLibraryExams(teacherEmail: string): ExamLibraryItem[] {
  const normEmail = normalizeEmail(teacherEmail) || "anon";
  return deduplicateAndSort(readLocalAll(normEmail));
}

/**
 * Ensures the full examJson body for a library item is available, fetching
 * exam_library/{id}/body/content on demand only when not already cached locally.
 */
export async function loadLibraryExamBody(
  teacherEmail: string,
  item: ExamLibraryItem
): Promise<string> {
  if (hasRealExamJsonBody(item.examJson)) {
    return sanitizeWorkbookExamJson(item.examJson);
  }
  const normEmail = normalizeEmail(teacherEmail) || "anon";
  const localItems = readLocalAll(normEmail);
  const cached = localItems.find((it) => it.id === item.id);
  if (cached && hasRealExamJsonBody(cached.examJson) && (!item.updatedAt || cached.updatedAt === item.updatedAt)) {
    return sanitizeWorkbookExamJson(cached.examJson);
  }
  if (!dbFirestore) {
    return cached?.examJson || item.examJson || "{}";
  }
  try {
    const bodySnap = await withPromiseTimeout(
      getDoc(doc(dbFirestore, "exam_library", item.id, "body", "content")),
      10_000,
      "Timeout lettura corpo verifica libreria."
    );
    if (bodySnap.exists()) {
      const bodyData = bodySnap.data() as any;
      if (hasRealExamJsonBody(bodyData?.examJson)) {
        const sanitized = sanitizeWorkbookExamJson(bodyData.examJson);
        const updatedLocal = localItems.map((it) =>
          it.id === item.id ? { ...it, examJson: sanitized } : it
        );
        if (!localItems.some((it) => it.id === item.id)) {
          updatedLocal.unshift({ ...item, examJson: sanitized });
        }
        writeLocalAll(normEmail, updatedLocal);
        return sanitized;
      }
    }
    // Fallback for legacy inline docs whose metadata was cached without body
    const metaSnap = await withPromiseTimeout(
      getDoc(doc(dbFirestore, "exam_library", item.id)),
      10_000,
      "Timeout lettura metadati verifica libreria."
    );
    if (metaSnap.exists()) {
      const metaData = metaSnap.data() as any;
      if (hasRealExamJsonBody(metaData?.examJson)) {
        const sanitized = sanitizeWorkbookExamJson(metaData.examJson);
        const updatedLocal = localItems.map((it) =>
          it.id === item.id ? { ...it, examJson: sanitized } : it
        );
        writeLocalAll(normEmail, updatedLocal);
        return sanitized;
      }
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.GET, `exam_library/${item.id}/body/content`);
    }
    console.warn("[examLibrary] Impossibile caricare il corpo della verifica dal Cloud:", err);
  }
  return cached?.examJson || item.examJson || "{}";
}

/**
 * Pure conflict-resolution check for listLibraryExams auto-push:
 * returns true ONLY for genuinely unsynced local creations/edits (`syncedToCloud === false`)
 * that are NOT deleted and NOT older than the Cloud copy already resolved in `itemsMap`.
 * Previously synced items (`syncedToCloud === true`) that are now absent from Cloud were
 * deleted on Cloud and MUST NEVER be re-uploaded.
 */
export function shouldPushLocalLibraryItem(
  localIt: Pick<ExamLibraryItem, "id" | "title" | "updatedAt" | "syncedToCloud" | "examJson">,
  resolvedInMap: Pick<ExamLibraryItem, "updatedAt" | "syncedToCloud"> | undefined,
  _cloudIds: ReadonlySet<string>,
  _cloudCleanTitles: ReadonlySet<string>,
  deletedIds?: ReadonlySet<string>,
  deletedTitles?: Readonly<Record<string, number>>
): boolean {
  if (!hasRealExamJsonBody(localIt.examJson)) return false;
  if (localIt.syncedToCloud !== false) return false;
  if (deletedIds?.has(localIt.id)) return false;
  if (deletedTitles && isDeletedByTitleTombstone(localIt.title, localIt.updatedAt, deletedTitles)) {
    return false;
  }
  if (
    resolvedInMap &&
    resolvedInMap.syncedToCloud === true &&
    String(resolvedInMap.updatedAt || "").localeCompare(String(localIt.updatedAt || "")) > 0
  ) {
    return false;
  }
  return true;
}

/**
 * Returns true if local storage has unsynced items or pending offline deletions
 * that require running listLibraryExams() to flush to Cloud Firestore.
 */
export function hasPendingLocalLibrarySync(teacherEmail: string): boolean {
  const normEmail = normalizeEmail(teacherEmail) || "anon";
  if (readDeletedIds(normEmail).size > 0) return true;
  return readLocalAll(normEmail).some((it) => it.syncedToCloud === false && hasRealExamJsonBody(it.examJson));
}

async function deleteLibraryDocPairFromCloud(docId: string): Promise<void> {
  if (!dbFirestore || !docId) return;
  await deleteDoc(doc(dbFirestore, "exam_library", docId, "body", "content")).catch(() => {});
  await deleteDoc(doc(dbFirestore, "exam_library", docId));
}

/**
 * Lists all saved exams owned by `teacherEmail` (including school/personal aliases and
 * legacy cloud-saved docs) from Cloud Firestore 'exam_library' + local cache.
 * Automatically flushes pending offline deletions and pushes genuinely unsynced local-only
 * saves up to Cloud without ever resurrecting deleted exams.
 */
export async function listLibraryExams(teacherEmail: string): Promise<ExamLibraryItem[]> {
  const normEmail = normalizeEmail(teacherEmail) || "anon";
  const localItems = readLocalAll(normEmail);
  const deletedIds = readDeletedIds(normEmail);
  const deletedTitles = readDeletedTitles(normEmail);
  const itemsMap = new Map<string, ExamLibraryItem>();

  for (const it of localItems) {
    itemsMap.set(it.id, it);
  }

  if (dbFirestore && !isClientFirestoreQuotaCoolingDown()) {
    let quotaHit = false;
    // Flush any pending offline deletions first so deleted items stay deleted across devices
    if (deletedIds.size > 0) {
      for (const delId of Array.from(deletedIds)) {
        try {
          await deleteLibraryDocPairFromCloud(delId);
          deletedIds.delete(delId);
        } catch (err) {
          if (isFirestoreQuotaExceededError(err)) {
            noteClientFirestoreQuotaExceeded();
            quotaHit = true;
            break;
          }
          if (isPermissionDeniedError(err)) {
            handleFirestoreError(err, OperationType.DELETE, `exam_library/${delId}`);
          }
        }
      }
      writeDeletedIds(normEmail, deletedIds);
    }

    if (!quotaHit) {
      try {
        const snap = await withPromiseTimeout(
          getDocs(query(collection(dbFirestore, "exam_library"), limit(250))),
          10_000,
          "Timeout sincronizzazione libreria verifiche."
        );
        const cloudIds = new Set<string>();
        const cloudCleanTitles = new Set<string>();
        const staleCloudIdsToPurge: string[] = [];

        snap.forEach((d) => {
          const id = d.id;
          const data = d.data() as any;
          if (!data || !belongsToTeacherEmail(data.teacherEmail, normEmail)) return;

          if (deletedIds.has(id)) {
            staleCloudIdsToPurge.push(id);
            return;
          }

          const cloudItem = firestoreDocToItem(id, data, normEmail);
          if (!cloudItem) return;

          if (isDeletedByTitleTombstone(cloudItem.title, cloudItem.updatedAt, deletedTitles)) {
            staleCloudIdsToPurge.push(id);
            return;
          }

          cloudIds.add(id);
          const ct = cleanExamTitle(cloudItem.title);
          if (ct) cloudCleanTitles.add(ct);

          const existing = itemsMap.get(id);
          if (!existing) {
            itemsMap.set(id, cloudItem);
          } else {
            const cmp = String(cloudItem.updatedAt).localeCompare(String(existing.updatedAt));
            const preservedBody =
              cloudItem.hasExternalBody && !hasRealExamJsonBody(cloudItem.examJson) && cmp === 0 && hasRealExamJsonBody(existing.examJson)
                ? existing.examJson
                : cloudItem.examJson;
            if (cmp > 0 || (cmp === 0 && (!existing.syncedToCloud || cloudItem.questionCount >= existing.questionCount))) {
              itemsMap.set(id, { ...cloudItem, examJson: preservedBody });
            } else if (existing.syncedToCloud === false && cmp < 0) {
              // Keep newer unsynced local copy so the push loop below updates Cloud
            } else {
              itemsMap.set(id, { ...existing, syncedToCloud: true });
            }
          }
        });

        // Any previously synced local item absent from Cloud was permanently deleted on Cloud:
        // drop it from the local cache so it can never reappear.
        for (const localIt of localItems) {
          if (localIt.syncedToCloud !== false && !cloudIds.has(localIt.id)) {
            itemsMap.delete(localIt.id);
          }
        }

        // Best-effort purge of any leftover Cloud copies matching local tombstones
        if (staleCloudIdsToPurge.length > 0) {
          for (const purgeId of staleCloudIdsToPurge) {
            try {
              await deleteLibraryDocPairFromCloud(purgeId);
              deletedIds.delete(purgeId);
            } catch (purgeErr) {
              if (isFirestoreQuotaExceededError(purgeErr)) {
                noteClientFirestoreQuotaExceeded();
                break;
              }
            }
          }
          writeDeletedIds(normEmail, deletedIds);
        }

        // Auto-sync ONLY genuinely unsynced local creations/edits up to Cloud Firestore
        for (const localIt of localItems) {
          if (deletedIds.has(localIt.id)) continue;
          const resolvedInMap = itemsMap.get(localIt.id);
          const needsPush = shouldPushLocalLibraryItem(
            localIt,
            resolvedInMap,
            cloudIds,
            cloudCleanTitles,
            deletedIds,
            deletedTitles
          );

          if (needsPush) {
            const localCleanTitle = cleanExamTitle(localIt.title);
            try {
              const toUpload: ExamLibraryItem = {
                ...localIt,
                teacherEmail: normalizeEmail(localIt.teacherEmail) || normEmail,
                hasExternalBody: true,
                syncedToCloud: true,
              };
              await setDoc(doc(dbFirestore, "exam_library", localIt.id, "body", "content"), buildFirestoreBodyPayload(toUpload));
              await setDoc(doc(dbFirestore, "exam_library", localIt.id), buildFirestorePayload(toUpload, { externalBody: true }), { merge: true });
              itemsMap.set(localIt.id, toUpload);
              cloudIds.add(localIt.id);
              if (localCleanTitle) cloudCleanTitles.add(localCleanTitle);
            } catch (pushErr) {
              if (isFirestoreQuotaExceededError(pushErr)) {
                noteClientFirestoreQuotaExceeded();
                break;
              }
              if (isPermissionDeniedError(pushErr)) {
                handleFirestoreError(pushErr, OperationType.WRITE, `exam_library/${localIt.id}`);
              }
              console.warn("[examLibrary] Sync automatico verso Cloud rimandato:", pushErr);
            }
          }
        }
      } catch (cloudErr: any) {
        if (isFirestoreQuotaExceededError(cloudErr)) {
          noteClientFirestoreQuotaExceeded();
        } else if (isPermissionDeniedError(cloudErr)) {
          handleFirestoreError(cloudErr, OperationType.LIST, "exam_library");
        }
        console.warn("[examLibrary] Lettura Firestore exam_library fallita (uso cache locale):", cloudErr);
      }
    }
  }

  const finalItems = deduplicateAndSort(Array.from(itemsMap.values()));
  writeLocalAll(normEmail, finalItems);
  return finalItems;
}

/**
 * Saves or updates an exam in both Cloud Firestore ('exam_library' collection)
 * and local browser cache, returning whether Cloud synchronization succeeded.
 */
export async function saveLibraryExam(
  item: NewLibraryExam,
  targetId?: string
): Promise<SaveLibraryResult> {
  const now = new Date().toISOString();
  const normEmail = normalizeEmail(item.teacherEmail) || "anon";
  const items = readLocalAll(normEmail);
  const cleanTitle = cleanExamTitle(item.title);

  let existingIndex = -1;
  if (targetId) {
    existingIndex = items.findIndex((it) => it.id === targetId);
  }
  if (existingIndex === -1 && cleanTitle) {
    existingIndex = items.findIndex((it) => cleanExamTitle(it.title) === cleanTitle);
  }

  let finalId = targetId || (existingIndex >= 0 ? items[existingIndex].id : "");
  if (!finalId) {
    finalId = `lib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  const sanitizedJson = sanitizeWorkbookExamJson(item.examJson);
  const normalizedSource = normalizeLibrarySource(item.source);

  const fullItem: ExamLibraryItem = {
    ...item,
    id: finalId,
    teacherEmail: normEmail,
    examJson: sanitizedJson,
    source: normalizedSource,
    createdAt: existingIndex >= 0 ? items[existingIndex].createdAt || now : now,
    updatedAt: now,
    syncedToCloud: false,
  };

  removeDeletedId(normEmail, finalId);
  removeDeletedTitle(normEmail, item.title);

  let syncedToCloud = false;
  let cloudError: string | undefined;

  if (dbFirestore && !isClientFirestoreQuotaCoolingDown()) {
    try {
      await setDoc(
        doc(dbFirestore, "exam_library", finalId, "body", "content"),
        buildFirestoreBodyPayload(fullItem)
      );
      await setDoc(
        doc(dbFirestore, "exam_library", finalId),
        buildFirestorePayload(fullItem, { externalBody: true }),
        { merge: true }
      );
      syncedToCloud = true;
      fullItem.hasExternalBody = true;
      fullItem.syncedToCloud = true;
    } catch (cloudErr: any) {
      if (isFirestoreQuotaExceededError(cloudErr)) {
        noteClientFirestoreQuotaExceeded();
      } else if (isPermissionDeniedError(cloudErr)) {
        handleFirestoreError(cloudErr, OperationType.WRITE, `exam_library/${finalId}`);
      }
      cloudError = cloudErr?.message || "connessione Cloud non disponibile";
      console.warn("[examLibrary] Salvataggio Firestore non riuscito:", cloudErr);
    }
  } else if (dbFirestore) {
    cloudError = "quota giornaliera Firestore temporaneamente esaurita (salvata in locale)";
  } else {
    cloudError = "database Cloud non configurato";
  }

  if (existingIndex >= 0) {
    items[existingIndex] = fullItem;
  } else {
    items.unshift(fullItem);
  }

  // Clean up duplicate-titled local entries (and remove stale duplicate Cloud doc if merged into a new ID)
  const duplicateIdsToClean: string[] = [];
  const deduplicated = items.filter((it) => {
    if (it.id === finalId) return true;
    const otherClean = cleanExamTitle(it.title);
    if (cleanTitle && otherClean === cleanTitle) {
      duplicateIdsToClean.push(it.id);
      return false;
    }
    return true;
  });
  writeLocalAll(normEmail, deduplicated);

  if (dbFirestore && syncedToCloud && duplicateIdsToClean.length > 0) {
    for (const dupId of duplicateIdsToClean) {
      try {
        await deleteLibraryDocPairFromCloud(dupId);
      } catch {}
    }
  }

  return { id: finalId, syncedToCloud, cloudError };
}

/**
 * Permanently deletes a saved exam (plus any hidden duplicate Cloud/local docs sharing
 * the same title) from every local cache bucket and Cloud Firestore.
 */
export async function deleteLibraryExam(
  teacherEmail: string,
  id: string,
  options?: { title?: string; duplicateIds?: string[] }
): Promise<DeleteLibraryResult> {
  const normEmail = normalizeEmail(teacherEmail) || "anon";
  const idsToDelete = new Set<string>([id, ...(options?.duplicateIds || [])].filter(Boolean));
  let resolvedTitle = String(options?.title || "").trim();

  // Inspect all local buckets to collect title + any sibling duplicates sharing the same title
  for (const bucket of getLocalStorageBuckets(normEmail)) {
    try {
      const raw = localStorage.getItem(keyFor(bucket));
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const it of parsed) {
        if (!it || !it.id) continue;
        if (idsToDelete.has(String(it.id))) {
          if (!resolvedTitle && it.title) resolvedTitle = String(it.title).trim();
          if (Array.isArray(it.duplicateCloudIds)) {
            for (const dId of it.duplicateCloudIds) {
              if (dId) idsToDelete.add(String(dId));
            }
          }
        }
      }
    } catch {}
  }

  const cleanT = cleanExamTitle(resolvedTitle);
  if (cleanT) {
    for (const bucket of getLocalStorageBuckets(normEmail)) {
      try {
        const raw = localStorage.getItem(keyFor(bucket));
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) continue;
        for (const it of parsed) {
          if (it && it.id && cleanExamTitle(it.title || "") === cleanT) {
            idsToDelete.add(String(it.id));
            if (Array.isArray(it.duplicateCloudIds)) {
              for (const dId of it.duplicateCloudIds) {
                if (dId) idsToDelete.add(String(dId));
              }
            }
          }
        }
      } catch {}
    }
  }

  // Persist tombstones BEFORE mutating caches/Cloud so no reload or duplicate doc can resurrect this exam
  addDeletedIds(normEmail, idsToDelete);
  if (resolvedTitle) {
    addDeletedTitle(normEmail, resolvedTitle);
  }

  // Purge from every local bucket
  const scopeKey = canonicalScopeKey(normEmail);
  for (const bucket of getLocalStorageBuckets(normEmail)) {
    try {
      const raw = localStorage.getItem(keyFor(bucket));
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((it: any) => {
          if (!it) return false;
          if (idsToDelete.has(String(it.id || ""))) return false;
          if (cleanT && cleanExamTitle(it.title || "") === cleanT) return false;
          return true;
        });
        if (bucket === scopeKey) {
          localStorage.setItem(keyFor(bucket), JSON.stringify(filtered));
        } else {
          localStorage.removeItem(keyFor(bucket));
        }
      }
    } catch {}
  }

  if (dbFirestore) {
    if (isClientFirestoreQuotaCoolingDown()) {
      return {
        deletedFromCloud: false,
        cloudError: "quota giornaliera Firestore temporaneamente esaurita (eliminata in locale)",
      };
    }
    let allDeletedFromCloud = true;
    let lastCloudError: string | undefined;
    for (const targetId of Array.from(idsToDelete)) {
      try {
        await deleteLibraryDocPairFromCloud(targetId);
        removeDeletedId(normEmail, targetId);
      } catch (cloudErr: any) {
        allDeletedFromCloud = false;
        if (isFirestoreQuotaExceededError(cloudErr)) {
          noteClientFirestoreQuotaExceeded();
        } else if (isPermissionDeniedError(cloudErr)) {
          handleFirestoreError(cloudErr, OperationType.DELETE, `exam_library/${targetId}`);
        }
        lastCloudError = cloudErr?.message || "connessione Cloud non disponibile";
        console.warn("[examLibrary] Eliminazione da Firestore rimandata:", cloudErr);
        if (isFirestoreQuotaExceededError(cloudErr)) break;
      }
    }
    return allDeletedFromCloud
      ? { deletedFromCloud: true }
      : { deletedFromCloud: false, cloudError: lastCloudError };
  }

  return { deletedFromCloud: false, cloudError: "database Cloud non configurato" };
}

/**
 * Renames a saved exam in both the teacher's local cache and Cloud Firestore ('exam_library'),
 * updating its title both in metadata and within examJson.
 */
export async function renameLibraryExam(
  teacherEmail: string,
  id: string,
  newTitle: string
): Promise<ExamLibraryItem | null> {
  const cleanTitle = (newTitle || "").trim().slice(0, 300);
  if (!cleanTitle) {
    throw new Error("Il titolo della verifica non può essere vuoto.");
  }

  const normEmail = normalizeEmail(teacherEmail) || "anon";
  removeDeletedTitle(normEmail, cleanTitle);
  const now = new Date().toISOString();
  let updatedItem: ExamLibraryItem | null = null;

  const arr = readLocalAll(normEmail);
  let changed = false;
  for (const it of arr) {
    if (it && it.id === id) {
      it.title = cleanTitle;
      it.updatedAt = now;
      it.syncedToCloud = false;
      if (it.examJson) {
        try {
          const parsed = JSON.parse(it.examJson);
          if (parsed && typeof parsed === "object") {
            parsed.title = cleanTitle;
            it.examJson = JSON.stringify(parsed, null, 2);
          }
        } catch {}
      }
      changed = true;
      updatedItem = { ...it };
    }
  }
  if (changed) {
    writeLocalAll(normEmail, arr);
  }

  if (dbFirestore && !isClientFirestoreQuotaCoolingDown()) {
    try {
      const docRef = doc(dbFirestore, "exam_library", id);
      const snap = await getDoc(docRef);
      let newExamJson = updatedItem?.examJson;

      if (snap.exists()) {
        const d = snap.data();
        const isExternal = d?.hasExternalBody === true;
        if (!hasRealExamJsonBody(newExamJson)) {
          if (isExternal) {
            const bodySnap = await getDoc(doc(dbFirestore, "exam_library", id, "body", "content")).catch(() => null);
            const rawBody = bodySnap?.exists() ? (bodySnap.data() as any)?.examJson : "";
            if (hasRealExamJsonBody(rawBody)) {
              try {
                const parsed = JSON.parse(rawBody);
                if (parsed && typeof parsed === "object") {
                  parsed.title = cleanTitle;
                  newExamJson = JSON.stringify(parsed, null, 2);
                }
              } catch {}
            }
          } else if (hasRealExamJsonBody(d?.examJson)) {
            try {
              const parsed = JSON.parse(d.examJson);
              if (parsed && typeof parsed === "object") {
                parsed.title = cleanTitle;
                newExamJson = JSON.stringify(parsed, null, 2);
              }
            } catch {}
          }
        }
        if (hasRealExamJsonBody(newExamJson)) {
          await setDoc(
            doc(dbFirestore, "exam_library", id, "body", "content"),
            {
              id,
              teacherEmail: normalizeEmail(d?.teacherEmail || normEmail) || normEmail,
              examJson: newExamJson,
              updatedAt: now,
            }
          );
          await setDoc(
            docRef,
            {
              title: cleanTitle,
              updatedAt: now,
              hasExternalBody: true,
              examJson: "{}",
            },
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            {
              title: cleanTitle,
              updatedAt: now,
            },
            { merge: true }
          );
        }
        if (updatedItem) {
          updatedItem.hasExternalBody = true;
          updatedItem.syncedToCloud = true;
        }
      } else if (updatedItem) {
        if (hasRealExamJsonBody(updatedItem.examJson)) {
          await setDoc(doc(dbFirestore, "exam_library", id, "body", "content"), buildFirestoreBodyPayload(updatedItem));
        }
        await setDoc(docRef, buildFirestorePayload(updatedItem, { externalBody: true }), { merge: true });
        updatedItem.hasExternalBody = true;
        updatedItem.syncedToCloud = true;
      }

      if (changed && updatedItem?.syncedToCloud) {
        writeLocalAll(normEmail, arr.map((it) => (it.id === id ? { ...it, syncedToCloud: true } : it)));
      }
    } catch (cloudErr) {
      if (isFirestoreQuotaExceededError(cloudErr)) {
        noteClientFirestoreQuotaExceeded();
      } else if (isPermissionDeniedError(cloudErr)) {
        handleFirestoreError(cloudErr, OperationType.WRITE, `exam_library/${id}`);
      }
      console.warn("[examLibrary] Aggiornamento Firestore fallito per rinomina:", cloudErr);
    }
  }

  return updatedItem;
}

export function formatLibraryDate(iso: string): string {
  return formatItalianDateTime(iso, "full_no_sec", "");
}

/** Safe filename from an exam title. */
export function libraryFilename(title: string, ext = "json"): string {
  const base =
    (title || "verifica")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9-_]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 60) || "verifica";
  return `${base}.${ext}`;
}

/** Triggers a browser download of a text file (export to disk). */
export function downloadTextFile(filename: string, text: string, mime = "application/json"): void {
  downloadBlobFile(text, filename, `${mime};charset=utf-8`, 2000);
}

/** Full-library backup payload (re-importable on another PC). */
export function buildLibraryBackup(items: ExamLibraryItem[]): string {
  return JSON.stringify(
    {
      app: "EducationalArchitect",
      kind: "exam-library-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      items: items.map((entry) => {
        const {
          id: _id,
          syncedToCloud: _synced,
          duplicateCloudIds: _dups,
          ...rest
        } = entry as ExamLibraryItem & { sharedCode?: string };
        delete (rest as { sharedCode?: string }).sharedCode;
        return rest;
      }),
    },
    null,
    2
  );
}

export const MAX_LIBRARY_BACKUP_BYTES = 15 * 1024 * 1024; // 15 MB total backup cap
export const MAX_LIBRARY_BACKUP_ITEMS = 250;
export const MAX_LIBRARY_EXAM_JSON_CHARS = 880_000; // aligned with firestore.rules <= 900000

function stripUnsafeKeysDeep(val: unknown, depth = 0): unknown {
  if (depth > 24 || val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map((item) => stripUnsafeKeysDeep(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(val as Record<string, unknown>)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    out[key] = stripUnsafeKeysDeep((val as Record<string, unknown>)[key], depth + 1);
  }
  return out;
}

/** Parses a backup file (full library bundle OR single exported exam JSON); throws a human-readable (Italian) error if invalid. */
export function parseLibraryBackup(raw: string, teacherEmail: string): NewLibraryExam[] {
  const rawStr = String(raw || "");
  if (rawStr.length > MAX_LIBRARY_BACKUP_BYTES) {
    throw new Error("Il file di backup supera la dimensione massima consentita (15 MB).");
  }
  let data: any;
  try {
    data = JSON.parse(rawStr);
  } catch {
    throw new Error("Il file non è un JSON valido.");
  }

  // Also support importing a single exported exam JSON downloaded via "Scarica JSON"
  const isSingleExamObject =
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    !Array.isArray(data.items) &&
    (Array.isArray(data.multipleChoice) ||
      Array.isArray(data.openEnded) ||
      Array.isArray(data.sections) ||
      Array.isArray(data.fillInTheBlank) ||
      Array.isArray(data.reflectionQuestions));

  if (isSingleExamObject) {
    const cleanExamObj = stripUnsafeKeysDeep(data) as Record<string, any>;
    const detected = countLibraryQuestions(cleanExamObj);
    const sanitizedJson = sanitizeWorkbookExamJson(JSON.stringify(cleanExamObj, null, 2));
    if (sanitizedJson.length > MAX_LIBRARY_EXAM_JSON_CHARS) {
      throw new Error("La verifica supera il limite massimo salvabile nel registro Cloud (~880 KB). Riduci le immagini allegate e riprova.");
    }
    return [
      {
        teacherEmail,
        title:
          String(cleanExamObj.title || "Verifica importata")
            .trim()
            .slice(0, 300) || "Verifica importata",
        examType: detected.type,
        examJson: sanitizedJson,
        source: "File JSON importato",
        questionCount: clampNonNegativeInt(detected.count, 0),
      },
    ];
  }

  const arr = Array.isArray(data) ? data : data && typeof data === "object" ? data.items : null;
  if (!Array.isArray(arr) || arr.length === 0) {
    throw new Error("Nessuna verifica trovata nel file di backup.");
  }
  if (arr.length > MAX_LIBRARY_BACKUP_ITEMS) {
    throw new Error(`Il file di backup contiene troppe verifiche (massimo ${MAX_LIBRARY_BACKUP_ITEMS} per importazione).`);
  }
  return arr.map((it: any, idx: number) => {
    if (!it || typeof it !== "object" || typeof it.examJson !== "string" || !it.examJson.trim()) {
      throw new Error(`Voce ${idx + 1} del backup senza esame valido.`);
    }
    if (it.examJson.length > MAX_LIBRARY_EXAM_JSON_CHARS) {
      throw new Error(`Voce ${idx + 1} ("${String(it.title || "?").slice(0, 60)}") supera il limite massimo di ~880 KB.`);
    }
    let parsedExam: any;
    try {
      parsedExam = JSON.parse(it.examJson);
    } catch {
      throw new Error(`Voce ${idx + 1} ("${String(it.title || "?").slice(0, 60)}") con JSON esame non valido.`);
    }
    if (!parsedExam || typeof parsedExam !== "object" || Array.isArray(parsedExam)) {
      throw new Error(`Voce ${idx + 1} ("${String(it.title || "?").slice(0, 60)}") non contiene una struttura esame valida.`);
    }
    const cleanExam = stripUnsafeKeysDeep(parsedExam) as Record<string, any>;
    const sanitizedJson = sanitizeWorkbookExamJson(JSON.stringify(cleanExam, null, 2));
    if (sanitizedJson.length > MAX_LIBRARY_EXAM_JSON_CHARS) {
      throw new Error(`Voce ${idx + 1} ("${String(it.title || "?").slice(0, 60)}") supera il limite massimo di ~880 KB.`);
    }
    const detected = countLibraryQuestions(cleanExam);
    const rawCount = Number(it.questionCount);
    const resolvedCount =
      Number.isFinite(rawCount) && rawCount > 0
        ? Math.min(Math.round(rawCount), 5000)
        : clampNonNegativeInt(detected.count, 0);
    return {
      teacherEmail,
      title:
        String(it.title || cleanExam?.title || `Verifica importata ${idx + 1}`)
          .trim()
          .slice(0, 300) || `Verifica importata ${idx + 1}`,
      examType: it.examType === "Workbook" || detected.type === "Workbook" ? "Workbook" : "Quiz",
      examJson: sanitizedJson,
      source: String(it.source || "Backup importato").trim().slice(0, 120) || "Backup importato",
      questionCount: resolvedCount,
    } as NewLibraryExam;
  });
}



