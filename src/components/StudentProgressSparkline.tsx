import React, { useMemo } from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import {
  buildSparklineGeometry,
  computeStudentProgressTrend,
  formatItalianGradeValue,
  StudentGradeSample,
} from "../utils/studentTrend";

interface StudentProgressSparklineProps {
  samples: StudentGradeSample[];
  variant: "compact" | "expanded";
  onSelectSubmissionId?: (submissionId: string) => void;
}

const StudentProgressSparkline: React.FC<StudentProgressSparklineProps> = ({
  samples,
  variant,
  onSelectSubmissionId,
}) => {
  const trend = useMemo(() => computeStudentProgressTrend(samples), [samples]);

  const compactGeo = useMemo(
    () => (variant === "compact" ? buildSparklineGeometry(trend.points, 76, 24, 5, 4) : null),
    [variant, trend.points]
  );

  const expandedGeo = useMemo(
    () => (variant === "expanded" ? buildSparklineGeometry(trend.points, 420, 92, 24, 12) : null),
    [variant, trend.points]
  );

  if (variant === "compact") {
    if (trend.gradedCount < 2 || !compactGeo) return null;
    const strokeClass =
      trend.direction === "up"
        ? "stroke-blue-600 dark:stroke-blue-400"
        : trend.direction === "down"
        ? "stroke-rose-600 dark:stroke-rose-400"
        : "stroke-slate-500 dark:stroke-slate-400";
    const latestCoord = compactGeo.coords[compactGeo.coords.length - 1];
    const deltaLabel =
      trend.delta !== null
        ? `${trend.delta > 0 ? "+" : ""}${trend.delta.toFixed(1).replace(".", ",")}`
        : "0,0";

    return (
      <div
        className="hidden md:flex items-center gap-1.5 shrink-0"
        title={`Andamento cronologico (${trend.gradedCount} prove): da ${formatItalianGradeValue(trend.firstGrade)} a ${formatItalianGradeValue(trend.latestGrade)} (${deltaLabel})`}
      >
        <svg
          width="76"
          height="24"
          viewBox="0 0 76 24"
          role="img"
          aria-label={`Grafico andamento voti: da ${formatItalianGradeValue(trend.firstGrade)} a ${formatItalianGradeValue(trend.latestGrade)}`}
          className="overflow-visible"
        >
          <line
            x1="4"
            x2="72"
            y1={compactGeo.sufficiencyY}
            y2={compactGeo.sufficiencyY}
            strokeDasharray="2 2"
            className="stroke-slate-300 dark:stroke-slate-600"
            strokeWidth="1"
          />
          <polyline
            fill="none"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={strokeClass}
            points={compactGeo.polylinePoints}
          />
          {latestCoord && (
            <circle
              cx={latestCoord.x}
              cy={latestCoord.y}
              r="2.6"
              className={
                latestCoord.sample.grade >= 6
                  ? "fill-blue-600 dark:fill-blue-400"
                  : "fill-rose-600 dark:fill-rose-400"
              }
            />
          )}
        </svg>
      </div>
    );
  }

  // Expanded longitudinal progress card inside student accordion
  if (trend.gradedCount < 2 || !expandedGeo) return null;

  const deltaText =
    trend.delta !== null
      ? `${trend.delta > 0 ? "+" : ""}${trend.delta.toFixed(1).replace(".", ",")}`
      : "0,0";

  const trendLabel =
    trend.direction === "up"
      ? `In miglioramento (${deltaText})`
      : trend.direction === "down"
      ? `In calo (${deltaText})`
      : `Andamento stabile (${deltaText})`;

  const trendColorClass =
    trend.direction === "up"
      ? "text-blue-700 dark:text-blue-300"
      : trend.direction === "down"
      ? "text-rose-700 dark:text-rose-400"
      : "text-slate-700 dark:text-slate-300";

  return (
    <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/[0.08] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Traiettoria Valutativa
          </span>
          <span className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${trendColorClass}`}>
            {trend.direction === "up" && <TrendingUp className="w-3.5 h-3.5" />}
            {trend.direction === "down" && <TrendingDown className="w-3.5 h-3.5" />}
            {trend.direction === "stable" && <Minus className="w-3.5 h-3.5" />}
            <span>{trendLabel}</span>
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 flex-wrap">
          <span>
            Sufficienze:{" "}
            <strong className={trend.sufficiencyRate >= 60 ? "text-blue-700 dark:text-blue-300" : "text-rose-700 dark:text-rose-400"}>
              {trend.sufficientCount}/{trend.gradedCount} ({trend.sufficiencyRate}%)
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Range:{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {formatItalianGradeValue(trend.minGrade)}–{formatItalianGradeValue(trend.maxGrade)}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Ultima:{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {formatItalianGradeValue(trend.latestGrade)}
            </strong>
          </span>
        </div>
      </div>

      {/* SVG Longitudinal Chart with 6.0 Sufficiency Baseline */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 420 92"
          role="img"
          aria-label={`Andamento cronologico di ${trend.gradedCount} prove valutate, media ${formatItalianGradeValue(trend.averageGrade)}, soglia sufficienza 6`}
          className="w-full min-w-[280px] h-24 overflow-visible"
        >
          {/* Top reference 10 */}
          <line
            x1="20"
            x2="404"
            y1="12"
            y2="12"
            className="stroke-slate-200 dark:stroke-white/[0.06]"
            strokeWidth="1"
          />
          <text
            x="2"
            y="15"
            className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
          >
            10
          </text>

          {/* Sufficiency threshold 6.0 */}
          <line
            x1="20"
            x2="404"
            y1={expandedGeo.sufficiencyY}
            y2={expandedGeo.sufficiencyY}
            strokeDasharray="4 3"
            className="stroke-amber-500/70 dark:stroke-amber-400/55"
            strokeWidth="1.2"
          />
          <text
            x="6"
            y={expandedGeo.sufficiencyY + 3}
            className="fill-amber-700 dark:fill-amber-300 text-[9px] font-mono font-bold"
          >
            6
          </text>

          {/* Bottom reference 2 */}
          <line
            x1="20"
            x2="404"
            y1="80"
            y2="80"
            className="stroke-slate-200 dark:stroke-white/[0.06]"
            strokeWidth="1"
          />
          <text
            x="6"
            y="83"
            className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
          >
            2
          </text>

          {/* Trajectory Line */}
          <polyline
            fill="none"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={
              trend.direction === "down"
                ? "stroke-rose-600 dark:stroke-rose-400"
                : "stroke-blue-600 dark:stroke-blue-400"
            }
            points={expandedGeo.polylinePoints}
          />

          {/* Data Nodes */}
          {expandedGeo.coords.map((pt, idx) => {
            const isSufficient = pt.sample.grade >= 6;
            const showLabelAbove = pt.y > 24;
            return (
              <g key={pt.sample.id}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  className={
                    isSufficient
                      ? "fill-blue-600 dark:fill-blue-400 stroke-white dark:stroke-[#0C0F14]"
                      : "fill-rose-600 dark:fill-rose-400 stroke-white dark:stroke-[#0C0F14]"
                  }
                  strokeWidth="1.5"
                >
                  <title>
                    {`Prova ${idx + 1}${pt.sample.dateLabel ? ` (${pt.sample.dateLabel})` : ""}: ${formatItalianGradeValue(pt.sample.grade)}${pt.sample.pin ? ` · PIN ${pt.sample.pin}` : ""}`}
                  </title>
                </circle>
                {(expandedGeo.coords.length <= 8 || idx === 0 || idx === expandedGeo.coords.length - 1) && (
                  <text
                    x={pt.x}
                    y={showLabelAbove ? pt.y - 8 : pt.y + 13}
                    textAnchor="middle"
                    className={`text-[9px] font-mono font-bold ${
                      isSufficient
                        ? "fill-slate-800 dark:fill-slate-200"
                        : "fill-rose-700 dark:fill-rose-300"
                    }`}
                  >
                    {formatItalianGradeValue(pt.sample.grade)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Chronological quick-jump buttons */}
      {onSelectSubmissionId && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 mr-1">
            Ordine cronologico:
          </span>
          {trend.points.map((pt, idx) => (
            <button
              key={pt.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSubmissionId(pt.id);
              }}
              title={`Apri prova #${idx + 1}${pt.dateLabel ? ` del ${pt.dateLabel}` : ""} (${formatItalianGradeValue(pt.grade)})`}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold tabular-nums cursor-pointer transition-colors ${
                pt.grade >= 6
                  ? "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/10 text-blue-700 dark:text-blue-300 hover:border-blue-500/50"
                  : "bg-rose-500/8 border-rose-500/25 text-rose-700 dark:text-rose-300 hover:border-rose-500/50"
              }`}
            >
              {idx + 1}. {formatItalianGradeValue(pt.grade)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default React.memo(StudentProgressSparkline);
