import React from "react";
import { Check, Lock, RefreshCw, Unlock } from "lucide-react";
import { normalizeClassLabel } from "../utils/classGrouping";
import type { LiveStudentRowData } from "./LiveStudentRowCard";

export interface ClassroomLiveLockedBannerProps {
  allLockedList: LiveStudentRowData[];
  classFilter: string;
  filter: string;
  unlockingId: string | null;
  unlockSuccessId: string | null;
  unlockingAll: boolean;
  unlockAllSuccess: boolean;
  getMonitorName: (s: Pick<LiveStudentRowData, "id" | "studentName" | "studentEmail">) => string;
  onShowAllClassesLocked: () => void;
  onFilterLocked: () => void;
  onRemoteUnlock: (studentId: string) => void;
  onUnlockAll: () => void;
}

const ClassroomLiveLockedBanner: React.FC<ClassroomLiveLockedBannerProps> = React.memo(
  ({
    allLockedList,
    classFilter,
    filter,
    unlockingId,
    unlockSuccessId,
    unlockingAll,
    unlockAllSuccess,
    getMonitorName,
    onShowAllClassesLocked,
    onFilterLocked,
    onRemoteUnlock,
    onUnlockAll,
  }) => {
    const lockedList =
      classFilter === "ALL"
        ? allLockedList
        : allLockedList.filter((s) => normalizeClassLabel(s.studentClass) === classFilter);
    const otherClassesLockedCount = allLockedList.length - lockedList.length;

    if (lockedList.length === 0) {
      return (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-500/40 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-amber-900 dark:text-amber-100 text-xs">
          <span className="flex items-center gap-2 font-medium">
            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              {otherClassesLockedCount === 1
                ? "1 studente è bloccato in un'altra classe di questa sessione."
                : `${otherClassesLockedCount} studenti sono bloccati in altre classi di questa sessione.`}
            </span>
          </span>
          <button
            type="button"
            onClick={onShowAllClassesLocked}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-900 dark:text-amber-100 font-bold text-[11px] cursor-pointer transition-colors"
          >
            Mostra tutte le classi ({allLockedList.length})
          </button>
        </div>
      );
    }

    return (
      <div className="p-4 bg-red-50 dark:bg-red-950/60 border-2 border-red-500/60 rounded-2xl flex flex-col gap-3 text-red-900 dark:text-red-100 animate-fadeIn shadow-xl shadow-red-950/40">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-red-500/20 border border-red-500/40 text-red-700 dark:text-red-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>
                  {lockedList.length === 1
                    ? `1 studente bloccato: ${getMonitorName(lockedList[0])}`
                    : classFilter !== "ALL"
                    ? `${lockedList.length} studenti bloccati nella classe ${classFilter}`
                    : `${lockedList.length} studenti hanno la prova attualmente bloccata`}
                </span>
                <span className="text-[11px] uppercase font-mono font-bold text-red-700 dark:text-red-300 tracking-wider">
                  [Intervento Richiesto]
                </span>
              </p>
              <p className="text-[11px] text-red-800 dark:text-red-200/90 mt-0.5">
                {lockedList.length === 1
                  ? `La prova di ${getMonitorName(lockedList[0])} è in attesa del tuo sblocco. Clicca su "Sblocca" per farlo ripartire istantaneamente.`
                  : "Gli studenti bloccati visualizzano la schermata di attesa e possono riprendere solo con il tuo sblocco."}
                {otherClassesLockedCount > 0 && (
                  <span className="ml-1.5 text-amber-800 dark:text-amber-200 font-semibold">
                    (+{otherClassesLockedCount} in altre classi)
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {lockedList.length === 1 ? (
              <button
                type="button"
                onClick={() => onRemoteUnlock(lockedList[0].id)}
                disabled={Boolean(unlockingId) || unlockingAll}
                className="flex-1 sm:flex-initial px-4 py-2 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                title={`Sblocca immediatamente la prova di ${getMonitorName(lockedList[0])}`}
              >
                {unlockSuccessId === lockedList[0].id ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{getMonitorName(lockedList[0])} Sbloccato ✓</span>
                  </>
                ) : unlockingId === lockedList[0].id ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Sblocco in corso...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>Sblocca {getMonitorName(lockedList[0])}</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={onUnlockAll}
                disabled={unlockingAll || Boolean(unlockingId)}
                className="flex-1 sm:flex-initial px-4 py-2 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                title={
                  classFilter !== "ALL"
                    ? `Sblocca simultaneamente gli studenti bloccati della classe ${classFilter}`
                    : "Sblocca simultaneamente tutti gli studenti bloccati di questa sessione"
                }
              >
                {unlockAllSuccess ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>
                      {classFilter !== "ALL" ? `Classe ${classFilter} Sbloccata ✓` : "Tutta l'Aula Sbloccata ✓"}
                    </span>
                  </>
                ) : unlockingAll ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Sblocco in corso...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>
                      {classFilter !== "ALL"
                        ? `Sblocca Classe ${classFilter} (${lockedList.length})`
                        : `Sblocca Tutta l'Aula (${lockedList.length})`}
                    </span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onFilterLocked}
              className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer border ${
                filter === "locked"
                  ? "bg-white text-slate-950 border-white"
                  : "bg-red-500/20 hover:bg-red-500/30 border-red-500/40 text-red-900 dark:text-red-100"
              }`}
            >
              Filtra Bloccati ({lockedList.length})
            </button>
          </div>
        </div>

        {lockedList.length > 1 && (
          <div className="pt-2 border-t border-red-500/30 flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-red-800 dark:text-red-200/90 font-medium">Sblocca singolo:</span>
            {lockedList.map((ls) => (
              <button
                key={ls.id}
                type="button"
                onClick={() => onRemoteUnlock(ls.id)}
                disabled={Boolean(unlockingId) || unlockingAll}
                className="px-2.5 py-1 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/50 text-blue-800 dark:text-blue-200 hover:text-slate-900 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                title={`Sblocca solo ${getMonitorName(ls)}`}
              >
                {unlockSuccessId === ls.id ? (
                  <>
                    <Check className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                    <span>{getMonitorName(ls)} ✓</span>
                  </>
                ) : unlockingId === ls.id ? (
                  <>
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>{getMonitorName(ls)}...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                    <span>Sblocca {getMonitorName(ls)}</span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
);

ClassroomLiveLockedBanner.displayName = "ClassroomLiveLockedBanner";

export default ClassroomLiveLockedBanner;
