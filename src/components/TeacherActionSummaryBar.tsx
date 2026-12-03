import React from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Radio,
  Sparkles,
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
      className="bg-slate-900/50 border border-white/10 rounded-3xl p-4 sm:p-5 backdrop-blur-md space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Da fare oggi
          </h3>
          {allClear && totalSubmissionsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-lg">
              <CheckCircle2 className="w-3 h-3" />
              Registro tutto in ordine
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-400">
          Clicca una voce per aprire subito l'elenco filtrato
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Open / Pending N.V. */}
        <button
          type="button"
          onClick={onSelectPendingNv}
          className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "pending_nv"
              ? "bg-rose-500/20 border-rose-400/60 shadow-md shadow-rose-500/10"
              : pendingNvCount > 0
              ? "bg-rose-950/35 border-rose-500/35 hover:border-rose-400/60 hover:bg-rose-950/50"
              : "bg-slate-950/50 border-white/5 hover:border-white/15"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold text-slate-300 truncate">
              Da correggere / N.V.
            </p>
            <p
              className={`text-2xl font-display font-extrabold leading-none ${
                pendingNvCount > 0 ? "text-rose-300" : "text-slate-500"
              }`}
            >
              {pendingNvCount}
            </p>
            <p className="text-[10px] text-slate-400 leading-snug">
              {pendingNvCount > 0
                ? "Prove in sospeso o con risposte da rivedere"
                : "Nessuna prova in sospeso"}
            </p>
          </div>
          <div
            className={`p-2 rounded-xl shrink-0 ${
              pendingNvCount > 0
                ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                : "bg-slate-900 text-slate-500 border border-white/5"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
        </button>

        {/* 2. Unvalidated submissions */}
        <button
          type="button"
          onClick={onSelectUnvalidated}
          className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "unvalidated"
              ? "bg-indigo-500/20 border-indigo-400/60 shadow-md shadow-indigo-500/10"
              : unvalidatedCount > 0
              ? "bg-indigo-950/35 border-indigo-500/35 hover:border-indigo-400/60 hover:bg-indigo-950/50"
              : "bg-slate-950/50 border-white/5 hover:border-white/15"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold text-slate-300 truncate">
              Da convalidare
            </p>
            <p
              className={`text-2xl font-display font-extrabold leading-none ${
                unvalidatedCount > 0 ? "text-indigo-300" : "text-slate-500"
              }`}
            >
              {unvalidatedCount}
            </p>
            <p className="text-[10px] text-slate-400 leading-snug">
              {unvalidatedCount > 0
                ? "Elaborati in attesa di conferma docente"
                : "Tutte le consegne convalidate"}
            </p>
          </div>
          <div
            className={`p-2 rounded-xl shrink-0 ${
              unvalidatedCount > 0
                ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                : "bg-slate-900 text-slate-500 border border-white/5"
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
          </div>
        </button>

        {/* 3. Anti-cheating alerts */}
        <button
          type="button"
          onClick={onSelectViolations}
          className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
            activeFilterStatus === "violations"
              ? "bg-amber-500/20 border-amber-400/60 shadow-md shadow-amber-500/10"
              : violationsCount > 0
              ? "bg-amber-950/30 border-amber-500/35 hover:border-amber-400/60 hover:bg-amber-950/45"
              : "bg-slate-950/50 border-white/5 hover:border-white/15"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold text-slate-300 truncate">
              Segnalazioni anti-copia
            </p>
            <p
              className={`text-2xl font-display font-extrabold leading-none ${
                violationsCount > 0 ? "text-amber-300" : "text-slate-500"
              }`}
            >
              {violationsCount}
            </p>
            <p className="text-[10px] text-slate-400 leading-snug">
              {violationsCount > 0
                ? "Consegne con cambio scheda o incolla"
                : "Nessuna anomalia rilevata"}
            </p>
          </div>
          <div
            className={`p-2 rounded-xl shrink-0 ${
              violationsCount > 0
                ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                : "bg-slate-900 text-slate-500 border border-white/5"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
        </button>

        {/* 4. Today's deliveries & Active Live Sessions */}
        <button
          type="button"
          onClick={onSelectTodayOrLive}
          className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
            activeLiveSessionsCount > 0
              ? "bg-emerald-950/35 border-emerald-500/40 hover:border-emerald-400/70 hover:bg-emerald-950/50"
              : todaySubmissionsCount > 0
              ? "bg-teal-950/30 border-teal-500/30 hover:border-teal-400/50"
              : "bg-slate-950/50 border-white/5 hover:border-white/15"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold text-slate-300 truncate">
              {activeLiveSessionsCount > 0 ? "Aula Live & Oggi" : "Consegne di oggi"}
            </p>
            <div className="flex items-baseline gap-2">
              <p
                className={`text-2xl font-display font-extrabold leading-none ${
                  activeLiveSessionsCount > 0
                    ? "text-emerald-300"
                    : todaySubmissionsCount > 0
                    ? "text-teal-300"
                    : "text-slate-500"
                }`}
              >
                {todaySubmissionsCount}
              </p>
              {activeLiveSessionsCount > 0 && (
                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded-md">
                  {activeLiveSessionsCount} live
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">
              {activeLiveSessionsCount > 0
                ? "Apri il Monitoraggio Live Aula"
                : todaySubmissionsCount > 0
                ? "Elaborati consegnati nella giornata"
                : "Nessuna consegna oggi"}
            </p>
          </div>
          <div
            className={`p-2 rounded-xl shrink-0 ${
              activeLiveSessionsCount > 0
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-slate-900 text-teal-400 border border-white/5"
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
