import React from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Radio,
} from "lucide-react";

export interface TeacherActionSummaryBarProps {
  pendingNvCount: number;
  unvalidatedCount: number;
  violationsCount: number;
  todaySubmissionsCount: number;
  activeLiveSessionsCount: number;
  totalSubmissionsCount: number;
  activeFilterStatus: "all" | "unvalidated" | "pending_nv" | "violations" | "attention";
  onSelectPendingNv: () => void;
  onSelectUnvalidated: () => void;
  onSelectViolations: () => void;
  onSelectTodayOrLive: () => void;
}

export const TeacherActionSummaryBar: React.FC<TeacherActionSummaryBarProps> = React.memo(({
  pendingNvCount,
  unvalidatedCount,
  violationsCount,
  todaySubmissionsCount,
  activeLiveSessionsCount,
  totalSubmissionsCount,
  activeFilterStatus,
  onSelectPendingNv,
  onSelectUnvalidated,
  onSelectViolations,
  onSelectTodayOrLive,
}) => {
  const allClear =
    pendingNvCount === 0 &&
    unvalidatedCount === 0 &&
    violationsCount === 0 &&
    activeLiveSessionsCount === 0;

  return (
    <section
      aria-label="Riepilogo rapido attività docente"
      className="ea-surface rounded-2xl overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3 border-b border-[#DCE2EC] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F1F5F9] tracking-tight">
            Priorità di oggi
          </h3>
          {allClear && totalSubmissionsCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Registro in ordine
            </span>
          )}
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Seleziona una voce per filtrare subito l&apos;elenco
        </span>
      </div>

      {/* Single-elevation 4-column hairline-divided metric strip (no nested card sandwiches) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#DCE2EC] dark:divide-white/[0.08]">
        {/* 1. Open / Pending N.V. */}
        <button
          type="button"
          onClick={onSelectPendingNv}
          aria-pressed={activeFilterStatus === "pending_nv"}
          className={`text-left px-4 sm:px-5 py-4 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "pending_nv"
              ? "bg-rose-500/[0.09] dark:bg-rose-500/15"
              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
              Da correggere / N.V.
            </p>
            <p
              className={`text-2xl font-display font-bold leading-none tabular-nums ${
                pendingNvCount > 0 ? "text-rose-700 dark:text-rose-300" : "text-slate-400 dark:text-slate-600"
              }`}
            >
              {pendingNvCount}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {pendingNvCount > 0
                ? "Prove in sospeso o da rivedere"
                : "Nessuna prova in sospeso"}
            </p>
          </div>
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              pendingNvCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400 dark:text-slate-600"
            }`}
          />
        </button>

        {/* 2. Unvalidated submissions */}
        <button
          type="button"
          onClick={onSelectUnvalidated}
          aria-pressed={activeFilterStatus === "unvalidated"}
          className={`text-left px-4 sm:px-5 py-4 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "unvalidated"
              ? "bg-sky-500/[0.09] dark:bg-sky-500/15"
              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
              Da convalidare
            </p>
            <p
              className={`text-2xl font-display font-bold leading-none tabular-nums ${
                unvalidatedCount > 0 ? "text-sky-700 dark:text-sky-300" : "text-slate-400 dark:text-slate-600"
              }`}
            >
              {unvalidatedCount}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {unvalidatedCount > 0
                ? "Elaborati in attesa di conferma"
                : "Tutte le consegne convalidate"}
            </p>
          </div>
          <ClipboardCheck
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              unvalidatedCount > 0 ? "text-sky-600 dark:text-sky-400" : "text-slate-400 dark:text-slate-600"
            }`}
          />
        </button>

        {/* 3. Anti-cheating alerts */}
        <button
          type="button"
          onClick={onSelectViolations}
          aria-pressed={activeFilterStatus === "violations"}
          className={`text-left px-4 sm:px-5 py-4 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "violations"
              ? "bg-amber-500/[0.1] dark:bg-amber-500/15"
              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
              Segnalazioni anti-copia
            </p>
            <p
              className={`text-2xl font-display font-bold leading-none tabular-nums ${
                violationsCount > 0 ? "text-amber-700 dark:text-amber-300" : "text-slate-400 dark:text-slate-600"
              }`}
            >
              {violationsCount}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {violationsCount > 0
                ? "Consegne con cambio scheda o incolla"
                : "Nessuna anomalia rilevata"}
            </p>
          </div>
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              violationsCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-600"
            }`}
          />
        </button>

        {/* 4. Today's deliveries & Active Live Sessions */}
        <button
          type="button"
          onClick={onSelectTodayOrLive}
          className={`text-left px-4 sm:px-5 py-4 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeLiveSessionsCount > 0
              ? "bg-blue-500/[0.07] dark:bg-blue-500/10 hover:bg-blue-500/[0.12] dark:hover:bg-blue-500/15"
              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
              {activeLiveSessionsCount > 0 ? "Aula Live e oggi" : "Consegne di oggi"}
            </p>
            <div className="flex items-baseline gap-2">
              <p
                className={`text-2xl font-display font-bold leading-none tabular-nums ${
                  activeLiveSessionsCount > 0 || todaySubmissionsCount > 0
                    ? "text-blue-700 dark:text-blue-300"
                    : "text-slate-400 dark:text-slate-600"
                }`}
              >
                {todaySubmissionsCount}
              </p>
              {activeLiveSessionsCount > 0 && (
                <span className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-300 tabular-nums">
                  · {activeLiveSessionsCount} live
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {activeLiveSessionsCount > 0
                ? "Apri il monitoraggio live aula"
                : todaySubmissionsCount > 0
                ? "Elaborati consegnati oggi"
                : "Nessuna consegna oggi"}
            </p>
          </div>
          {activeLiveSessionsCount > 0 ? (
            <Radio className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          ) : (
            <CalendarClock
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                todaySubmissionsCount > 0 ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-600"
              }`}
            />
          )}
        </button>
      </div>
    </section>
  );
});
TeacherActionSummaryBar.displayName = "TeacherActionSummaryBar";
