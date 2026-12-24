import React, { useMemo } from "react";
import { Clock, AlertTriangle, Accessibility, History, Scale, CheckCircle } from "lucide-react";
import {
  calibrateWorkloadFromHistory,
  compareTrackWorkloads,
  computeRemainingMinutesFromHHMM,
  estimateExamWorkload,
  HistoricalSessionRef,
  HistoricalSubmissionRef,
} from "../utils/examWorkload";

interface ExamWorkloadBadgeProps {
  examData: unknown;
  secondaryExamData?: unknown;
  secondaryTrackLabel?: string;
  expiryTime: string;
  isExpiryCustom: boolean;
  onApplyRecommendedMinutes?: (minutes: number) => void;
  historicalSubmissions?: HistoricalSubmissionRef[];
  historicalSessions?: HistoricalSessionRef[];
}

/**
 * Displays a compact workload breakdown and realistic completion-time estimate
 * (Standard + BES/DSA +30% per Legge 170/2010), optionally refined with historical
 * completion times and Fila A vs Fila B workload balance diagnostics.
 */
const ExamWorkloadBadge: React.FC<ExamWorkloadBadgeProps> = ({
  examData,
  secondaryExamData,
  secondaryTrackLabel = "Fila B",
  expiryTime,
  isExpiryCustom,
  onApplyRecommendedMinutes,
  historicalSubmissions,
  historicalSessions,
}) => {
  const workload = useMemo(() => estimateExamWorkload(examData), [examData]);
  const calibration = useMemo(
    () =>
      workload && historicalSubmissions && historicalSessions
        ? calibrateWorkloadFromHistory(workload, examData, historicalSubmissions, historicalSessions)
        : null,
    [workload, examData, historicalSubmissions, historicalSessions]
  );
  const trackComparison = useMemo(
    () => (secondaryExamData ? compareTrackWorkloads(examData, secondaryExamData) : null),
    [examData, secondaryExamData]
  );

  if (!workload) return null;

  const recommendedMinutes = calibration?.calibratedStandardMinutes ?? workload.standardMinutes;
  const recommendedBesMinutes = calibration?.calibratedBesDsaMinutes ?? workload.besDsaMinutes;
  const hasCalibratedDiff =
    Boolean(calibration) && calibration!.calibratedStandardMinutes !== workload.standardMinutes;

  const remainingCustomMins = isExpiryCustom
    ? computeRemainingMinutesFromHHMM(expiryTime)
    : null;
  const isDurationTight =
    remainingCustomMins !== null &&
    remainingCustomMins > 0 &&
    remainingCustomMins < recommendedMinutes;

  const parts: string[] = [];
  if (workload.multipleChoiceCount > 0) parts.push(`${workload.multipleChoiceCount} chiuse`);
  if (workload.openEndedCount > 0) parts.push(`${workload.openEndedCount} aperte`);
  if (workload.fillInTheBlankCount > 0) parts.push(`${workload.fillInTheBlankCount} complet.`);
  if (workload.gridCount > 0) parts.push(`${workload.gridCount} griglie`);
  if (workload.reflectionCount > 0) parts.push(`${workload.reflectionCount} rifless.`);

  return (
    <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/[0.08] space-y-2 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
          <Clock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
          <span>Stima Durata:</span>
          <strong className="font-mono text-blue-700 dark:text-blue-300 tabular-nums">
            ~{recommendedMinutes} min
          </strong>
          <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400">
            ({workload.densityLabel})
          </span>
        </span>

        <span
          className="inline-flex items-center gap-1 text-[11px] font-mono text-indigo-700 dark:text-indigo-300 font-semibold tabular-nums"
          title="Tempo compensativo consigliato +30% per studenti BES/DSA (Legge 170/2010)"
        >
          <Accessibility className="w-3.5 h-3.5 shrink-0" />
          <span>BES/DSA: ~{recommendedBesMinutes} min</span>
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <span className="font-mono tabular-nums">
          {workload.totalQuestions} quesiti ({parts.join(" · ")}) · {workload.readingWordCount} parole
        </span>
        {onApplyRecommendedMinutes && !isDurationTight && (
          <button
            type="button"
            onClick={() => onApplyRecommendedMinutes(recommendedMinutes)}
            className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 underline underline-offset-2 cursor-pointer transition-colors"
            title={`Imposta automaticamente la scadenza della sessione a +${recommendedMinutes} minuti da ora`}
          >
            Imposta +{recommendedMinutes}m
          </button>
        )}
      </div>

      {calibration && (
        <div className="pt-1.5 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <History className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />
            {hasCalibratedDiff ? (
              <span>
                Calibrata sullo storico ({calibration.sessionsAnalyzed}{" "}
                {calibration.sessionsAnalyzed === 1 ? "sessione" : "sessioni"} · {calibration.deliveriesAnalyzed} consegne):{" "}
                <strong className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                  {calibration.deltaPercent >= 0 ? `+${calibration.deltaPercent}%` : `${calibration.deltaPercent}%`}
                </strong>{" "}
                rispetto alla base ({workload.standardMinutes}m).
              </span>
            ) : (
              <span>
                Stima confermata dallo storico ({calibration.sessionsAnalyzed}{" "}
                {calibration.sessionsAnalyzed === 1 ? "sessione" : "sessioni"} · {calibration.deliveriesAnalyzed} consegne).
              </span>
            )}
          </span>
        </div>
      )}

      {trackComparison && (
        <div
          className={`pt-1.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            trackComparison.status === "imbalanced"
              ? "border-amber-500/30 text-amber-800 dark:text-amber-300"
              : trackComparison.status === "slight_diff"
              ? "border-indigo-500/20 text-indigo-800 dark:text-indigo-300"
              : "border-slate-200/80 dark:border-white/[0.06] text-emerald-800 dark:text-emerald-300"
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            {trackComparison.status === "imbalanced" ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : trackComparison.status === "balanced" ? (
              <CheckCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Scale className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              Equilibrio Fila A vs {secondaryTrackLabel}:{" "}
              <strong className="font-mono tabular-nums">
                ~{trackComparison.filaAMinutes}m ({trackComparison.filaAQuestions} q.) vs ~{trackComparison.filaBMinutes}m ({trackComparison.filaBQuestions} q.)
              </strong>
            </span>
          </span>
          <span className="font-semibold tabular-nums">
            {trackComparison.summaryLabel}
            {trackComparison.minutesDelta !== 0
              ? ` (${trackComparison.minutesDelta > 0 ? `+${trackComparison.minutesDelta}` : trackComparison.minutesDelta}m)`
              : ""}
          </span>
        </div>
      )}

      {isDurationTight && (
        <div className="pt-2 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Scadenza impostata ({remainingCustomMins} min) inferiore al tempo stimato (~{recommendedMinutes} min).
            </span>
          </span>
          {onApplyRecommendedMinutes && (
            <button
              type="button"
              onClick={() => onApplyRecommendedMinutes(recommendedMinutes)}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer transition-colors shrink-0"
            >
              Adatta a +{recommendedMinutes}m
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default React.memo(ExamWorkloadBadge);

