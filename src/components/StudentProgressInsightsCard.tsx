import React, { useMemo } from "react";
import { Target, CheckCircle2, ArrowUpRight, ArrowDownRight, Activity } from "lucide-react";
import StudentProgressSparkline from "./StudentProgressSparkline";
import { StudentGradeSample } from "../utils/studentTrend";
import {
  CalibrationSample,
  computeMetacognitiveCalibration,
  formatSignedItalianGap,
} from "../utils/metacognitiveCalibration";

interface StudentProgressInsightsCardProps {
  gradeSamples: StudentGradeSample[];
  calibrationSamples: CalibrationSample[];
}

/**
 * Student-facing longitudinal learning progress & metacognitive calibration panel.
 * Combines chronological grade sparkline with self-assessment calibration feedback.
 */
const StudentProgressInsightsCard: React.FC<StudentProgressInsightsCardProps> = ({
  gradeSamples,
  calibrationSamples,
}) => {
  const calibration = useMemo(
    () => computeMetacognitiveCalibration(calibrationSamples),
    [calibrationSamples]
  );

  const showSparkline = gradeSamples.length >= 2;
  const showCalibration = calibration.pairedCount >= 2;

  if (!showSparkline && !showCalibration) return null;

  const profileToneClass =
    calibration.profile === "calibrated"
      ? "text-blue-700 dark:text-blue-300"
      : calibration.profile === "underestimates"
      ? "text-indigo-700 dark:text-indigo-300"
      : calibration.profile === "overestimates"
      ? "text-amber-700 dark:text-amber-300"
      : "text-slate-700 dark:text-slate-300";

  return (
    <div className="space-y-3 text-left">
      {showSparkline && (
        <StudentProgressSparkline samples={gradeSamples} variant="expanded" />
      )}

      {showCalibration && (
        <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/[0.08] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                <Target className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>Calibrazione Metacognitiva</span>
              </span>
              <span className={`inline-flex items-center gap-1 text-xs font-bold ${profileToneClass}`}>
                {calibration.profile === "calibrated" && <CheckCircle2 className="w-3.5 h-3.5" />}
                {calibration.profile === "underestimates" && <ArrowUpRight className="w-3.5 h-3.5" />}
                {calibration.profile === "overestimates" && <ArrowDownRight className="w-3.5 h-3.5" />}
                {calibration.profile === "variable" && <Activity className="w-3.5 h-3.5" />}
                <span>{calibration.headline}</span>
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 flex-wrap">
              <span>
                Scarto medio:{" "}
                <strong className="text-slate-900 dark:text-slate-100">
                  {formatSignedItalianGap(calibration.meanSignedGap)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Stime centrate:{" "}
                <strong className="text-blue-700 dark:text-blue-300">
                  {calibration.closeMatchCount}/{calibration.pairedCount} ({calibration.closeMatchRate}%)
                </strong>
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {calibration.guidance}
          </p>
        </div>
      )}
    </div>
  );
};

export default React.memo(StudentProgressInsightsCard);
