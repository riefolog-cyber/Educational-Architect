import React, { useMemo } from "react";
import { BarChart3, AlertTriangle, TrendingDown, Target, Award } from "lucide-react";
import {
  ClassSubmissionSample,
  computeClassAnalytics,
} from "../utils/classDistribution";
import { formatItalianGradeValue } from "../utils/studentTrend";
import { formatSignedItalianGap } from "../utils/metacognitiveCalibration";

interface ClassDistributionCardProps {
  classNameLabel: string;
  samples: ClassSubmissionSample[];
  onInspectSubmissionId?: (submissionId: string) => void;
}

const BAND_BAR_STYLES: Record<string, { bar: string; text: string }> = {
  severe: {
    bar: "bg-rose-600 dark:bg-rose-500",
    text: "text-rose-700 dark:text-rose-300",
  },
  insufficient: {
    bar: "bg-amber-500 dark:bg-amber-400",
    text: "text-amber-800 dark:text-amber-300",
  },
  sufficient: {
    bar: "bg-sky-500 dark:bg-sky-400",
    text: "text-sky-800 dark:text-sky-300",
  },
  good: {
    bar: "bg-blue-600 dark:bg-blue-400",
    text: "text-blue-700 dark:text-blue-300",
  },
  excellent: {
    bar: "bg-indigo-600 dark:bg-indigo-400",
    text: "text-indigo-700 dark:text-indigo-300",
  },
};

/**
 * Class-level Italian grade band histogram, prioritized recovery radar,
 * and aggregate metacognitive calibration insight for teacher class reviews.
 */
const ClassDistributionCard: React.FC<ClassDistributionCardProps> = ({
  classNameLabel,
  samples,
  onInspectSubmissionId,
}) => {
  const analytics = useMemo(() => computeClassAnalytics(samples), [samples]);

  if (analytics.gradedCount === 0) return null;

  const maxBandCount = Math.max(1, ...analytics.bands.map((b) => b.count));

  return (
    <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/[0.08] space-y-3.5 text-left">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <BarChart3 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Distribuzione Fasce Voto — {classNameLabel}</span>
          </span>
          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
            ({analytics.gradedCount} {analytics.gradedCount === 1 ? "prova valutata" : "prove valutate"})
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 flex-wrap">
          {analytics.excellenceCount > 0 && (
            <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-semibold">
              <Award className="w-3.5 h-3.5" />
              <span>{analytics.excellenceCount} eccellenze (≥8)</span>
            </span>
          )}
          {analytics.calibration.pairedCount >= 2 && (
            <span
              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300"
              title={`Calibrazione autovalutazione classe su ${analytics.calibration.pairedCount} prove: scarto medio ${formatSignedItalianGap(analytics.calibration.meanSignedGap)}, stime centrate ${analytics.calibration.closeMatchRate}%`}
            >
              <Target className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>
                Autoval. classe: <strong>{formatSignedItalianGap(analytics.calibration.meanSignedGap)}</strong> ({analytics.calibration.closeMatchRate}% centrate)
              </span>
            </span>
          )}
        </div>
      </div>

      {/* 5 Italian Scholastic Grade Bands Histogram */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        {analytics.bands.map((band) => {
          const style = BAND_BAR_STYLES[band.key] || BAND_BAR_STYLES.good;
          const relWidth = band.count > 0 ? Math.max(8, Math.round((band.count / maxBandCount) * 100)) : 0;
          return (
            <div
              key={band.key}
              className="p-2.5 rounded-lg bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.06] space-y-1.5"
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className={`text-[11px] font-mono font-bold tabular-nums ${style.text}`}>
                  {band.shortRange}
                </span>
                <span className="text-[11px] font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {band.count} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">({band.percentage}%)</span>
                </span>
              </div>
              <div
                className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden"
                role="img"
                aria-label={`Fascia ${band.label} (${band.shortRange}): ${band.count} prove, ${band.percentage} percento`}
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${style.bar}`}
                  style={{ width: `${relWidth}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate">{band.label}</p>
            </div>
          );
        })}
      </div>

      {/* Prioritized Recovery Radar */}
      {analytics.recoveryCandidates.length > 0 && (
        <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.06] space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Radar Recupero & Supporto ({analytics.recoveryCandidates.length})</span>
            </span>
            <span className="text-[10px] text-slate-600 dark:text-slate-400">
              Studenti con media &lt; 6 o calo ≥ 1 punto
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {analytics.recoveryCandidates.slice(0, 6).map((cand) => (
              <div
                key={cand.studentKey}
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#131820] border border-amber-500/25 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {cand.displayLabel}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                    <span className={cand.averageGrade < 6 ? "text-rose-700 dark:text-rose-400 font-bold" : "text-amber-800 dark:text-amber-300 font-bold"}>
                      Media {formatItalianGradeValue(cand.averageGrade)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Ultima {formatItalianGradeValue(cand.latestGrade)}</span>
                    {cand.delta !== null && cand.delta <= -1.0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-400 font-semibold">
                          <TrendingDown className="w-3 h-3" />
                          <span>{cand.delta.toFixed(1).replace(".", ",")}</span>
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {onInspectSubmissionId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectSubmissionId(cand.latestSubmissionId);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Esamina ultima
                  </button>
                )}
              </div>
            ))}
          </div>
          {analytics.recoveryCandidates.length > 6 && (
            <p className="text-[10px] text-slate-600 dark:text-slate-400">
              +{analytics.recoveryCandidates.length - 6} altri studenti da monitorare nell&apos;elenco sottostante.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default React.memo(ClassDistributionCard);
