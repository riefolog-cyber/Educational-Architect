import React, { useMemo, useState } from "react";
import { Gauge, AlertTriangle, CheckCircle2, Clock, Send, ChevronDown, ChevronUp } from "lucide-react";
import {
  computeClassroomPacing,
  LivePacingSessionWindow,
  LivePacingStudentInput,
} from "../utils/liveClassroomPacing";

interface ClassroomPacingStripProps {
  students: LivePacingStudentInput[];
  sessionWindow: LivePacingSessionWindow;
  nowMs: number;
  onExtendTenMinutes?: () => void;
  extending?: boolean;
  onSelectStudentForNotice?: (studentId: string) => void;
}

/**
 * Compact live classroom pacing bar comparing average student completion against elapsed time,
 * plus a proactive silent-stall detector for students lagging sharply behind without lock alerts.
 */
const ClassroomPacingStrip: React.FC<ClassroomPacingStripProps> = ({
  students,
  sessionWindow,
  nowMs,
  onExtendTenMinutes,
  extending,
  onSelectStudentForNotice,
}) => {
  const [showStalled, setShowStalled] = useState(false);

  const snapshot = useMemo(
    () => computeClassroomPacing(students, sessionWindow, nowMs),
    [students, sessionWindow, nowMs]
  );

  if (!snapshot || snapshot.totalTracked < 2) return null;

  const statusTone =
    snapshot.status === "behind"
      ? "text-amber-800 dark:text-amber-300"
      : snapshot.status === "ahead" || snapshot.status === "wrapping_up"
      ? "text-blue-700 dark:text-blue-300"
      : "text-slate-800 dark:text-slate-200";

  return (
    <div className="p-3 rounded-2xl bg-slate-50/90 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/[0.08] space-y-2 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className={`inline-flex items-center gap-1.5 font-bold ${statusTone}`}>
            {snapshot.status === "behind" ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : snapshot.status === "wrapping_up" ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Gauge className="w-3.5 h-3.5 shrink-0 text-blue-700 dark:text-blue-400" />
            )}
            <span>{snapshot.headline}</span>
          </span>

          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            Media completamento:{" "}
            <strong className="text-slate-900 dark:text-slate-100">{snapshot.avgProgressPercent}%</strong>
          </span>

          {snapshot.elapsedPercent !== null && (
            <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
              · Tempo trascorso:{" "}
              <strong className="text-slate-900 dark:text-slate-100">{snapshot.elapsedPercent}%</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {snapshot.suggestExtension && onExtendTenMinutes && (
            <button
              type="button"
              disabled={extending}
              onClick={onExtendTenMinutes}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
              title="Concedi +10 minuti all'intera classe per allineare il tempo al ritmo medio"
            >
              <Clock className="w-3 h-3" />
              <span>Valuta +10 min</span>
            </button>
          )}

          {snapshot.stalledStudents.length > 0 && (
            <button
              type="button"
              aria-expanded={showStalled}
              onClick={() => setShowStalled((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-900 dark:text-amber-200 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <span>
                {snapshot.stalledStudents.length}{" "}
                {snapshot.stalledStudents.length === 1 ? "alunno in stallo" : "alunni in stallo"}
              </span>
              {showStalled ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Dual comparison progress bar (Class Avg vs Elapsed Time marker) */}
      <div
        className="relative h-2 w-full rounded-full bg-slate-200/80 dark:bg-white/[0.07] overflow-hidden"
        role="img"
        aria-label={`Completamento medio aula ${snapshot.avgProgressPercent} percento${snapshot.elapsedPercent !== null ? `, tempo trascorso ${snapshot.elapsedPercent} percento` : ""}`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            snapshot.status === "behind" ? "bg-amber-500 dark:bg-amber-400" : "bg-blue-600 dark:bg-blue-400"
          }`}
          style={{ width: `${snapshot.avgProgressPercent}%` }}
        />
        {snapshot.elapsedPercent !== null && (
          <div
            aria-hidden="true"
            title={`Tempo trascorso: ${snapshot.elapsedPercent}%`}
            className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white/90"
            style={{ left: `${Math.min(99, Math.max(1, snapshot.elapsedPercent))}%` }}
          />
        )}
      </div>

      {/* Quiet Stalled Students Expandable List */}
      {showStalled && snapshot.stalledStudents.length > 0 && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Studenti attivi (non bloccati) con avanzamento molto basso rispetto al tempo trascorso:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {snapshot.stalledStudents.map((stu) => (
              <div
                key={stu.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#131820] border border-amber-500/30 text-xs"
              >
                <span className="font-semibold text-slate-900 dark:text-slate-100 max-w-[150px] truncate">
                  {stu.displayLabel}
                </span>
                <span className="font-mono text-[10px] text-amber-800 dark:text-amber-300 tabular-nums">
                  {stu.progressPercent}%
                </span>
                {onSelectStudentForNotice && (
                  <button
                    type="button"
                    onClick={() => onSelectStudentForNotice(stu.id)}
                    aria-label={`Invia avviso di supporto a ${stu.displayLabel}`}
                    title={`Invia un messaggio rapido di supporto a ${stu.displayLabel}`}
                    className="p-0.5 text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-200 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(ClassroomPacingStrip);
