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

export const TeacherActionSummaryBar: React.FC<TeacherActionSummaryBarProps> = ({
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
      className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight">
            Priorità di oggi
          </h3>
          {allClear && totalSubmissionsCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Registro in ordine
            </span>
          )}
        </div>
        <span className="text-xs text-slate-600 dark:text-[#8E9AAE]">
          Seleziona una voce per filtrare subito l'elenco
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Open / Pending N.V. */}
        <button
          type="button"
          onClick={onSelectPendingNv}
          className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "pending_nv"
              ? "bg-rose-500/15 border-rose-400/50"
              : pendingNvCount > 0
              ? "bg-slate-100 dark:bg-[#0B0F17] border-rose-500/30 hover:border-rose-400/50"
              : "bg-slate-100 dark:bg-[#0B0F17] border-slate-200/80 dark:border-white/[0.06] hover:border-white/[0.14]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] truncate">
              Da correggere / N.V.
            </p>
            <p
              className={`text-2xl font-display font-extrabold leading-none tabular-nums ${
                pendingNvCount > 0 ? "text-rose-700 dark:text-rose-300" : "text-slate-500 dark:text-[#5F6C82]"
              }`}
            >
              {pendingNvCount}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug">
              {pendingNvCount > 0
                ? "Prove in sospeso o da rivedere"
                : "Nessuna prova in sospeso"}
            </p>
          </div>
          <div
            className={`p-2 rounded-lg shrink-0 border ${
              pendingNvCount > 0
                ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25"
                : "bg-white dark:bg-[#111622] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06]"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
        </button>

        {/* 2. Unvalidated submissions */}
        <button
          type="button"
          onClick={onSelectUnvalidated}
          className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "unvalidated"
              ? "bg-sky-500/15 border-sky-400/50"
              : unvalidatedCount > 0
              ? "bg-slate-100 dark:bg-[#0B0F17] border-sky-500/30 hover:border-sky-400/50"
              : "bg-slate-100 dark:bg-[#0B0F17] border-slate-200/80 dark:border-white/[0.06] hover:border-white/[0.14]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] truncate">
              Da convalidare
            </p>
            <p
              className={`text-2xl font-display font-extrabold leading-none tabular-nums ${
                unvalidatedCount > 0 ? "text-sky-700 dark:text-sky-300" : "text-slate-500 dark:text-[#5F6C82]"
              }`}
            >
              {unvalidatedCount}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug">
              {unvalidatedCount > 0
                ? "Elaborati in attesa di conferma"
                : "Tutte le consegne convalidate"}
            </p>
          </div>
          <div
            className={`p-2 rounded-lg shrink-0 border ${
              unvalidatedCount > 0
                ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25"
                : "bg-white dark:bg-[#111622] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06]"
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
          </div>
        </button>

        {/* 3. Anti-cheating alerts */}
        <button
          type="button"
          onClick={onSelectViolations}
          className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "violations"
              ? "bg-amber-500/15 border-amber-400/50"
              : violationsCount > 0
              ? "bg-slate-100 dark:bg-[#0B0F17] border-amber-500/30 hover:border-amber-400/50"
              : "bg-slate-100 dark:bg-[#0B0F17] border-slate-200/80 dark:border-white/[0.06] hover:border-white/[0.14]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] truncate">
              Segnalazioni anti-copia
            </p>
            <p
              className={`text-2xl font-display font-extrabold leading-none tabular-nums ${
                violationsCount > 0 ? "text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-[#5F6C82]"
              }`}
            >
              {violationsCount}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug">
              {violationsCount > 0
                ? "Consegne con cambio scheda o incolla"
                : "Nessuna anomalia rilevata"}
            </p>
          </div>
          <div
            className={`p-2 rounded-lg shrink-0 border ${
              violationsCount > 0
                ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
                : "bg-white dark:bg-[#111622] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06]"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
        </button>

        {/* 4. Today's deliveries & Active Live Sessions */}
        <button
          type="button"
          onClick={onSelectTodayOrLive}
          className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
            activeLiveSessionsCount > 0
              ? "bg-emerald-500/10 border-emerald-400/40 hover:border-emerald-400/65"
              : todaySubmissionsCount > 0
              ? "bg-slate-100 dark:bg-[#0B0F17] border-emerald-500/25 hover:border-emerald-400/45"
              : "bg-slate-100 dark:bg-[#0B0F17] border-slate-200/80 dark:border-white/[0.06] hover:border-white/[0.14]"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] truncate">
              {activeLiveSessionsCount > 0 ? "Aula Live e oggi" : "Consegne di oggi"}
            </p>
            <div className="flex items-baseline gap-2">
              <p
                className={`text-2xl font-display font-extrabold leading-none tabular-nums ${
                  activeLiveSessionsCount > 0 || todaySubmissionsCount > 0
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-slate-500 dark:text-[#5F6C82]"
                }`}
              >
                {todaySubmissionsCount}
              </p>
              {activeLiveSessionsCount > 0 && (
                <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  · {activeLiveSessionsCount} live
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug">
              {activeLiveSessionsCount > 0
                ? "Apri il monitoraggio live aula"
                : todaySubmissionsCount > 0
                ? "Elaborati consegnati oggi"
                : "Nessuna consegna oggi"}
            </p>
          </div>
          <div
            className={`p-2 rounded-lg shrink-0 border ${
              activeLiveSessionsCount > 0
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : todaySubmissionsCount > 0
                ? "bg-white dark:bg-[#111622] text-emerald-700 dark:text-emerald-400 border-slate-200 dark:border-white/[0.08]"
                : "bg-white dark:bg-[#111622] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06]"
            }`}
          >
            {activeLiveSessionsCount > 0 ? (
              <Radio className="w-4 h-4" />
            ) : (
              <CalendarClock className="w-4 h-4" />
            )}
          </div>
        </button>
      </div>
    </section>
  );
};
