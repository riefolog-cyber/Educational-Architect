import React from "react";
import { Award, Clock, Lock, Printer, RefreshCw, Trash2 } from "lucide-react";
import type { SavedSubmission } from "../types";
import { UNSPECIFIED_CLASS_LABEL } from "../utils/classGrouping";
import { getSubmissionBlindCode } from "../utils/privacyPseudonym";
import type { ChronologicalSortMode } from "./TeacherSubmissionsFilterBar";

export interface SubmissionTableMeta {
  totalViolations: number;
  pendingOpen: number;
  displayGrade: string;
  hasDiscrepancy: boolean;
  resolvedClass?: string;
  objectiveScoreLabel?: string;
}

export interface TeacherChronologicalTableProps {
  filteredSubmissions: SavedSubmission[];
  submissionMetaMap: Map<string, SubmissionTableMeta>;
  chronologicalSortBy: ChronologicalSortMode;
  setChronologicalSortBy: React.Dispatch<React.SetStateAction<ChronologicalSortMode>>;
  loadingSubmissions: boolean;
  blindGradingMode: boolean;
  recalculatingId: string | null;
  confirmDeleteId: string | null;
  setConfirmDeleteId: React.Dispatch<React.SetStateAction<string | null>>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  onRecalculateGrade: (sub: SavedSubmission) => void;
  onInspectSubmission: (sub: SavedSubmission) => void;
  onPrintSubmission: (sub: SavedSubmission) => void;
  onDeleteSubmission: (id: string) => void;
}

export const TeacherChronologicalTable: React.FC<TeacherChronologicalTableProps> = ({
  filteredSubmissions,
  submissionMetaMap,
  chronologicalSortBy,
  setChronologicalSortBy,
  loadingSubmissions,
  blindGradingMode,
  recalculatingId,
  confirmDeleteId,
  setConfirmDeleteId,
  displaySubmissionGrade,
  onRecalculateGrade,
  onInspectSubmission,
  onPrintSubmission,
  onDeleteSubmission,
}) => {
  return (
    <div className="space-y-3 animate-fadeIn">
      {chronologicalSortBy === "grade_desc" && (
        <div className="flex items-center justify-between px-3.5 py-2 bg-teal-500/10 border border-teal-500/20 rounded-xl text-teal-300 text-xs font-semibold">
          <span className="flex items-center gap-2">
            <Award className="w-4 h-4 text-teal-400" />
            <span>
              Elenco studenti ordinato per <b>Voto IA decrescente (10 ➔ 1)</b>
            </span>
          </span>
          <span className="text-[11px] text-teal-400/80 font-mono">
            {filteredSubmissions.length} {filteredSubmissions.length === 1 ? "elaborato" : "elaborati"}
          </span>
        </div>
      )}
      {chronologicalSortBy === "recent" && (
        <div className="flex items-center justify-between px-3.5 py-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-300 text-xs font-semibold">
          <span className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-400" />
            <span>
              Elenco ordinato per <b>Consegne più recenti</b> (ultimi elaborati ricevuti in alto)
            </span>
          </span>
          <span className="text-[11px] text-indigo-400/80 font-mono">
            {filteredSubmissions.length} {filteredSubmissions.length === 1 ? "elaborato" : "elaborati"}
          </span>
        </div>
      )}
      <div className="overflow-x-auto border border-white/5 rounded-2xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-950/80 text-slate-400 uppercase tracking-wider font-bold text-[10px] border-b border-white/5 select-none">
              <th className="p-2 sm:p-3 text-center w-12">#</th>
              <th
                onClick={() => setChronologicalSortBy((prev) => (prev === "name_asc" ? "recent" : "name_asc"))}
                className="p-2 sm:p-3 cursor-pointer hover:text-white transition-colors"
                title="Clicca per ordinare per nome studente (A-Z)"
              >
                <span className="inline-flex items-center gap-1">
                  <span>Studente</span>
                  {chronologicalSortBy === "name_asc" && <span className="text-teal-400 font-bold">↓</span>}
                </span>
              </th>
              <th
                onClick={() => setChronologicalSortBy("recent")}
                className="p-2 sm:p-3 cursor-pointer hover:text-white transition-colors"
                title="Clicca per ordinare per data consegna più recente"
              >
                <span className="inline-flex items-center gap-1">
                  <span>Tipologia / Consegna</span>
                  {chronologicalSortBy === "recent" && <span className="text-indigo-400 font-bold">↓</span>}
                </span>
              </th>
              <th
                onClick={() => setChronologicalSortBy((prev) => (prev === "grade_desc" ? "grade_asc" : "grade_desc"))}
                className="p-2 sm:p-3 text-center cursor-pointer hover:text-teal-300 transition-colors"
                title="Clicca per invertire ordinamento Voto IA (Decrescente 10➔1 / Crescente 1➔10)"
              >
                <span className="inline-flex items-center gap-1 justify-center">
                  <span>Voto IA</span>
                  {chronologicalSortBy === "grade_desc" && <span className="text-teal-400 font-bold">↓</span>}
                  {chronologicalSortBy === "grade_asc" && <span className="text-teal-400 font-bold">↑</span>}
                </span>
              </th>
              <th className="p-2 sm:p-3 text-center">Autoval.</th>
              <th
                onClick={() =>
                  setChronologicalSortBy((prev) => (prev === "violations_desc" ? "grade_desc" : "violations_desc"))
                }
                className="p-2 sm:p-3 text-center cursor-pointer hover:text-amber-300 transition-colors"
                title="Clicca per ordinare per note anticopia"
              >
                <span className="inline-flex items-center gap-1 justify-center">
                  <span>Note Copia</span>
                  {chronologicalSortBy === "violations_desc" && <span className="text-amber-400 font-bold">↓</span>}
                </span>
              </th>
              <th className="p-2 sm:p-3 text-right">Azioni</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 bg-slate-950/20">
            {loadingSubmissions ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400 text-xs">
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-teal-400" />
                    <span>Lettura record da database in corso...</span>
                  </div>
                </td>
              </tr>
            ) : filteredSubmissions.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400 text-xs italic">
                  Nessun elaborato archiviato corrisponde ai criteri impostati.
                </td>
              </tr>
            ) : (
              filteredSubmissions.map((sub, sIdx) => {
                const meta = submissionMetaMap.get(sub.id);
                const totalViolations =
                  meta?.totalViolations ??
                  ((sub.AntiCopia_TabSwitch || 0) +
                    (sub.AntiCopia_IncollaBloccato || 0) +
                    (sub.AntiCopia_SchermoDiviso || 0));
                const pendingOpen = meta?.pendingOpen ?? 0;
                const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                const subHasDiscrepancy = meta?.hasDiscrepancy ?? false;
                return (
                  <tr key={sub.id} className="hover:bg-white/5 transition-colors group">
                    <td className="p-2 sm:p-3 text-center font-mono font-bold text-xs">
                      {chronologicalSortBy === "grade_desc" ? (
                        sIdx === 0 ? (
                          <span className="text-amber-300 font-extrabold" title="1° Posto Voto IA">
                            🥇 1
                          </span>
                        ) : sIdx === 1 ? (
                          <span className="text-slate-300 font-extrabold" title="2° Posto Voto IA">
                            🥈 2
                          </span>
                        ) : sIdx === 2 ? (
                          <span className="text-amber-600 font-extrabold" title="3° Posto Voto IA">
                            🥉 3
                          </span>
                        ) : (
                          <span className="text-slate-500">{sIdx + 1}</span>
                        )
                      ) : (
                        <span className="text-slate-500">{sIdx + 1}</span>
                      )}
                    </td>
                    <td className="p-2 sm:p-3 max-w-[80px] sm:max-w-[200px]">
                      {blindGradingMode ? (
                        <div>
                          <p className="font-mono font-bold text-amber-300 truncate text-[11px] sm:text-xs">
                            Studente {getSubmissionBlindCode(sub)}
                          </p>
                          <p className="hidden sm:block text-[9px] text-slate-500 font-mono italic truncate mt-0.5">
                            • Identità Cieca (GDPR) •
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="font-semibold text-white truncate text-[11px] sm:text-xs">
                            {sub.Nome || "Anonimo"}
                          </p>
                          <p className="hidden sm:block text-[10px] text-slate-400 truncate mt-0.5">{sub.Email}</p>
                        </div>
                      )}
                    </td>
                    <td className="p-2 sm:p-3">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 sm:px-2 py-0.5 rounded text-[9px] sm:text-[10px] uppercase font-mono font-bold ${
                            sub.Tipo === "Quiz"
                              ? "bg-teal-500/10 text-teal-400 border border-teal-500/10"
                              : "bg-purple-500/10 text-purple-400 border border-purple-500/10"
                          }`}
                        >
                          {sub.Tipo}
                        </span>
                        {sub.Pin && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] bg-slate-800 text-slate-300 font-mono border border-white/5 font-semibold">
                            PIN: {sub.Pin}
                          </span>
                        )}
                        {meta?.resolvedClass && meta.resolvedClass !== UNSPECIFIED_CLASS_LABEL && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] bg-teal-500/15 text-teal-200 font-mono border border-teal-500/30 font-semibold">
                            {meta.resolvedClass}
                          </span>
                        )}
                        {sub.Soluzioni_Differite ? (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] bg-amber-500/15 text-amber-300 font-mono border border-amber-500/30 font-semibold"
                            title="Soluzioni ancora bloccate per lo studente (Rilascio Differito)"
                          >
                            <Lock className="w-2.5 h-2.5" />
                            Differite
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 whitespace-nowrap">
                        {new Date(sub.Timestamp).toLocaleDateString("it-IT", { month: "2-digit", day: "2-digit" })}
                        <span className="hidden sm:inline">
                          {" "}
                          {new Date(sub.Timestamp).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </p>
                    </td>
                    <td
                      className={`p-2 sm:p-3 text-center font-display font-extrabold text-xs sm:text-sm ${
                        subGradeLabel === "N.V." ? "text-rose-400" : "text-teal-400"
                      }`}
                    >
                      <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                        <span>{subGradeLabel}</span>
                        {meta?.objectiveScoreLabel && (
                          <span
                            className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-800/90 text-slate-300 border border-white/10 whitespace-nowrap"
                            title={`Quesiti giusti: ${meta.objectiveScoreLabel}`}
                          >
                            {meta.objectiveScoreLabel}
                          </span>
                        )}
                      </div>
                      {subHasDiscrepancy && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRecalculateGrade(sub);
                          }}
                          disabled={recalculatingId === sub.id}
                          className="block mx-auto mt-1 px-1.5 py-0.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[9px] rounded font-mono cursor-pointer transition-all animate-pulse"
                          title="Discrepanza rilevata: Prova a 15 crocette con 0 domande aperte. Clicca per correggere il voto automaticamente"
                        >
                          {recalculatingId === sub.id ? "..." : "⚠️ Correggi Voto"}
                        </button>
                      )}
                      {pendingOpen > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectSubmission(sub);
                          }}
                          className="block mx-auto mt-1 px-1.5 py-0.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 text-[9px] rounded font-mono cursor-pointer transition-colors"
                          title={`${pendingOpen} domanda/e aperta/e consegnata/e ma non ancora valutata/e. Apri la scheda e usa "Ricalcola Voto".`}
                        >
                          {pendingOpen} aperte da valutare
                        </button>
                      )}
                    </td>
                    <td className="p-2 sm:p-3 text-center font-display font-medium text-indigo-400 text-[10px] sm:text-xs">
                      {sub.Autovalutazione ? `${sub.Autovalutazione}/10` : "—"}
                    </td>
                    <td className="p-2 sm:p-3 text-center">
                      {totalViolations > 0 ? (
                        <span className="px-1 py-0.5 sm:px-1.5 bg-yellow-500/10 border border-yellow-500/10 text-yellow-500 rounded text-[9px] sm:text-[10px] font-semibold flex flex-col items-center justify-center font-mono leading-tight">
                          <span className="text-yellow-400 text-[10px] sm:text-[11px]">{totalViolations}</span>
                          <span className="text-[7px] sm:text-[8px] uppercase tracking-wider">Segn.</span>
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-mono text-[10px] sm:text-[11px] font-bold">✓</span>
                      )}
                    </td>
                    <td className="p-1 sm:p-3 text-right">
                      <div className="flex justify-end items-center gap-2">
                        {confirmDeleteId === sub.id ? (
                          <div className="flex items-center gap-1.5 bg-red-950/40 border border-red-500/35 p-1 rounded-xl animate-fadeIn">
                            <span className="text-[10px] text-red-300 font-bold px-1.5 uppercase select-none">
                              Eliminare?
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteSubmission(sub.id)}
                              className="px-2 py-1 bg-red-500 hover:bg-red-400 text-slate-950 font-bold text-[10px] rounded-lg transition-colors cursor-pointer select-none"
                            >
                              Sì
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-[10px] rounded-lg transition-colors cursor-pointer select-none"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onPrintSubmission(sub);
                              }}
                              className="p-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 hover:text-white rounded-lg transition-colors cursor-pointer border border-indigo-500/20"
                              title="Stampa Scheda Valutazione A4 / PDF"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectSubmission(sub)}
                              className="px-2.5 py-1 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 text-[10px] font-bold rounded cursor-pointer"
                            >
                              Esamina
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sub.id)}
                              className="text-red-400 hover:text-red-300 p-1.5 bg-red-500/10 hover:bg-red-500/20 rounded transition-colors cursor-pointer"
                              title="Elimina valutazione"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
