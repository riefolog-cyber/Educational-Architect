import { useCallback, useMemo, useState } from "react";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import {
  dbFirestore,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
} from "../firebase";
import {
  formatItalianDateTime,
  isSubmissionPendingGrade,
  parseFlexibleTimestampMs,
  parseItalianGrade,
} from "../utils";
import { withPromiseTimeout } from "../utils/networkResilience";
import { doesSubmissionBelongToZeroPiiCode } from "../utils/zeroPiiRoster";
import type { StudentGradeSample } from "../utils/studentTrend";
import { parseSelfAssessmentGrade, type CalibrationSample } from "../utils/metacognitiveCalibration";

export type StudentHistoryTypeFilter = "ALL" | "Quiz" | "Workbook" | "DEFERRED";

export interface StudentHistoryInsights {
  gradeSamples: StudentGradeSample[];
  calibrationSamples: CalibrationSample[];
  validatedCount: number;
  avgNum: number | null;
}

/**
 * Pure aggregation helper computing longitudinal grade samples, metacognitive
 * calibration pairs, teacher-validated count (Convalida_Docente_At), and numeric average.
 */
export function computeStudentHistoryInsights(historyList: any[]): StudentHistoryInsights {
  const gradeSamples: StudentGradeSample[] = [];
  const calibrationSamples: CalibrationSample[] = [];
  let validatedCount = 0;
  let gradeSum = 0;
  let gradeCount = 0;

  for (const item of historyList) {
    if (!item) continue;
    if (Boolean(item?.Convalida_Docente_At)) validatedCount++;
    if (isSubmissionPendingGrade(item)) continue;
    const numericGrade = parseItalianGrade(item?.Voto_Suggerito);
    if (isNaN(numericGrade) || numericGrade <= 0) continue;
    gradeSum += numericGrade;
    gradeCount++;
    if (numericGrade >= 1 && numericGrade <= 10.5) {
      gradeSamples.push({
        id: String(item.id || `${item.Pin || "sub"}_${item.Timestamp || gradeSamples.length}`),
        timestampMs: parseFlexibleTimestampMs(item.Timestamp),
        grade: numericGrade,
        tipo: item.Tipo,
        pin: item.Pin,
        dateLabel: formatItalianDateTime(item.Timestamp, "date_short", ""),
      });
      const selfNum = parseSelfAssessmentGrade(item?.Autovalutazione);
      if (selfNum !== null) {
        calibrationSamples.push({ selfGrade: selfNum, actualGrade: numericGrade });
      }
    }
  }

  const avgNum = gradeCount > 0 ? gradeSum / gradeCount : null;
  return { gradeSamples, calibrationSamples, validatedCount, avgNum };
}

interface UseStudentHistoryParams {
  userEmail?: string | null;
  isZeroPiiUser: boolean;
  zeroPiiCode: string;
}

/**
 * Domain hook managing the student's cloud submission archive, Zero-PII ownership
 * filtering, client-side search/filter state, and memoized KPI/trend insights.
 */
export function useStudentHistory({
  userEmail,
  isZeroPiiUser,
  zeroPiiCode,
}: UseStudentHistoryParams) {
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [historyClassFilter, setHistoryClassFilter] = useState<string>("ALL");
  const [historyTypeFilter, setHistoryTypeFilter] = useState<StudentHistoryTypeFilter>("ALL");
  const [historySearchQuery, setHistorySearchQuery] = useState<string>("");
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string>("");
  const [selectedPastSub, setSelectedPastSub] = useState<any | null>(null);

  const historyInsights = useMemo(
    () => computeStudentHistoryInsights(historyList),
    [historyList]
  );

  const loadHistory = useCallback(async () => {
    if (!dbFirestore || !userEmail) return;
    if (isClientFirestoreQuotaCoolingDown()) {
      setHistoryError(
        "Quota giornaliera del database temporaneamente esaurita: lo storico tornerà disponibile dopo il reset giornaliero."
      );
      return;
    }
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const q = query(
        collection(dbFirestore, "valutazioni"),
        where("Email", "==", userEmail),
        limit(30)
      );
      const querySnapshot = await withPromiseTimeout(
        getDocs(q),
        10_000,
        "Timeout caricamento storico consegne."
      );
      const byId = new Map<string, any>();
      querySnapshot.forEach((docSnap) => {
        byId.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
      });

      // For Zero-PII students, also include submissions whose code was corrected by the teacher
      // (Pseudo_Id reassigned to this student's real code while original synthetic Email stayed immutable).
      if (isZeroPiiUser && zeroPiiCode) {
        try {
          const pseudoQ = query(
            collection(dbFirestore, "valutazioni"),
            where("Pseudo_Id", "==", zeroPiiCode),
            limit(30)
          );
          const pseudoSnap = await withPromiseTimeout(
            getDocs(pseudoQ),
            10_000,
            "Timeout caricamento storico pseudonimo."
          );
          pseudoSnap.forEach((docSnap) => {
            byId.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
          });
        } catch (pseudoErr) {
          if (isFirestoreQuotaExceededError(pseudoErr)) {
            noteClientFirestoreQuotaExceeded();
          }
        }
      }

      const list: any[] = Array.from(byId.values()).filter((item) => {
        if (isZeroPiiUser && zeroPiiCode) {
          return doesSubmissionBelongToZeroPiiCode(item, zeroPiiCode);
        }
        return true;
      });
      list.sort((a, b) => parseFlexibleTimestampMs(b.Timestamp) - parseFlexibleTimestampMs(a.Timestamp));
      setHistoryList(list);
    } catch (err: any) {
      if (isFirestoreQuotaExceededError(err)) {
        noteClientFirestoreQuotaExceeded();
        setHistoryError(
          "Quota giornaliera del database temporaneamente esaurita: lo storico tornerà disponibile dopo il reset giornaliero."
        );
      } else {
        console.error("Errore caricamento storico:", err);
        setHistoryError("Impossibile caricare lo storico delle prove: " + err.message);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [userEmail, isZeroPiiUser, zeroPiiCode]);

  return {
    historyList,
    setHistoryList,
    historyInsights,
    historyClassFilter,
    setHistoryClassFilter,
    historyTypeFilter,
    setHistoryTypeFilter,
    historySearchQuery,
    setHistorySearchQuery,
    historyLoading,
    historyError,
    setHistoryError,
    selectedPastSub,
    setSelectedPastSub,
    loadHistory,
  };
}
