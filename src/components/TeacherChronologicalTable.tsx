import React from "react";
import { Award, Check, Clock, KeyRound, Lock, Printer, RefreshCw, Trash2 } from "lucide-react";
import type { SavedSubmission } from "../types";
import { formatItalianDateTime, formatSelfAssessmentDisplay } from "../utils";
import { UNSPECIFIED_CLASS_LABEL } from "../utils/classGrouping";
import { getSubmissionBlindCode } from "../utils/privacyPseudonym";
import { extractZeroPiiCodeFromEntity, isZeroPiiSubmission } from "../utils/zeroPiiRoster";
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
        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-[#090D14] border border-emerald-500/25 rounded-xl text-xs">
          <span className="flex items-center gap-2 text-slate-700 dark:text-[#C6D0DF]">
            <Award className="w-4 h-4 text-[#9A6B20] dark:text-[#D4A55A] shrink-0" />
            <span>
              Elenco ordinato per <strong className="text-slate-900 dark:text-[#F3F5F8] font-semibold">Voto IA decrescente (10 → 1)</strong>
            </span>
          </span>
          <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
            {filteredSubmissions.length} {filteredSubmissions.length === 1 ? "elaborato" : "elaborati"}
          </span>
        </div>
      )}
      {chronologicalSortBy === "recent" && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-[#090D14] border border-[#E2DFD6] dark:border-white/[0.08] rounded-xl text-xs">
          <span className="flex items-center gap-2 text-slate-700 dark:text-[#C6D0DF]">
            <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              Elenco ordinato per <strong className="text-slate-900 dark:text-[#F3F5F8] font-semibold">Consegne più recenti</strong>
            </span>
          </span>
          <span className="text-[11px] text-slate-600 dark:text-[#8E9AAE] font-mono tabular-nums">
            {filteredSubmissions.length} {filteredSubmissions.length === 1 ? "elaborato" : "elaborati"}
          </span>
        </div>
      )}
      <div className="overflow-x-auto border border-[#E2DFD6] dark:border-white/[0.08] rounded-2xl bg-white dark:bg-[#101622]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 dark:bg-[#090D14] text-slate-600 dark:text-[#8E9AAE] font-semibold text-[11px] border-b border-[#E2DFD6] dark:border-white/[0.08] select-none">
              <th className="p-2.5 sm:p-3 text-center w-12 font-mono">#</th>
              <th
                onClick={() => setChronologicalSortBy((prev) => (prev === "name_asc" ? "recent" : "name_asc"))}
                className="p-2.5 sm:p-3 cursor-pointer hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors"
                title="Clicca per ordinare per nome studente (A–Z)"
              >
                <span className="inline-flex items-center gap-1">
                  <span>Studente</span>
                  {chronologicalSortBy === "name_asc" && <span className="text-emerald-700 dark:text-emerald-400 font-bold">↓</span>}
                </span>
              </th>
              <th
                onClick={() => setChronologicalSortBy("recent")}
                className="p-2.5 sm:p-3 cursor-pointer hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors"
                title="Clicca per ordinare per data consegna più recente"
              >
                <span className="inline-flex items-center gap-1">
                  <span>Prova e consegna</span>
                  {chronologicalSortBy === "recent" && <span className="text-emerald-700 dark:text-emerald-400 font-bold">↓</span>}
                </span>
              </th>
              <th
                onClick={() => setChronologicalSortBy((prev) => (prev === "grade_desc" ? "grade_asc" : "grade_desc"))}
                className="p-2.5 sm:p-3 text-center cursor-pointer hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
                title="Clicca per invertire ordinamento Voto IA"
              >
                <span className="inline-flex items-center gap-1 justify-center">
                  <span>Voto IA</span>
                  {chronologicalSortBy === "grade_desc" && <span className="text-emerald-700 dark:text-emerald-400 font-bold">↓</span>}
                  {chronologicalSortBy === "grade_asc" && <span className="text-emerald-700 dark:text-emerald-400 font-bold">↑</span>}
                </span>
              </th>
              <th className="p-2.5 sm:p-3 text-center">Autoval.</th>
              <th
                onClick={() =>
                  setChronologicalSortBy((prev) => (prev === "violations_desc" ? "grade_desc" : "violations_desc"))
                }
                className="p-2.5 sm:p-3 text-center cursor-pointer hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                title="Clicca per ordinare per note anticopia"
              >
                <span className="inline-flex items-center gap-1 justify-center">
                  <span>Integrità</span>
                  {chronologicalSortBy === "violations_desc" && <span className="text-amber-700 dark:text-amber-400 font-bold">↓</span>}
                </span>
              </th>
              <th className="p-2.5 sm:p-3 text-right">Azioni</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
            {loadingSubmissions ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-600 dark:text-[#8E9AAE] text-xs">
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-emerald-700 dark:text-emerald-400" />
                    <span>Lettura record da database in corso...</span>
                  </div>
                </td>
              </tr>
            ) : filteredSubmissions.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-600 dark:text-[#8E9AAE] text-xs">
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
                const numericGrade = Number.parseFloat(subGradeLabel.replace(",", "."));
                const gradeTone =
                  subGradeLabel === "N.V."
                    ? "text-amber-700 dark:text-amber-300"
                    : Number.isFinite(numericGrade) && numericGrade < 6
                    ? "text-rose-700 dark:text-rose-300"
                    : "text-emerald-700 dark:text-emerald-300";

                return (
                  <tr key={sub.id} className="ea-cv-auto hover:bg-[#F5F4EF]/80 dark:hover:bg-white/[0.025] transition-colors group">
                    <td className="p-2.5 sm:p-3 text-center font-mono tabular-nums text-xs">
                      {chronologicalSortBy === "grade_desc" && sIdx < 3 ? (
                        <span
                          className={`font-bold ${
                            sIdx === 0
                              ? "text-[#9A6B20] dark:text-[#D4A55A]"
                              : sIdx === 1
                              ? "text-slate-700 dark:text-[#C6D0DF]"
                              : "text-amber-500/80"
                          }`}
                          title={`${sIdx + 1}° posto per Voto IA`}
                        >
                          {String(sIdx + 1).padStart(2, "0")}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-[#5F6C82]">{String(sIdx + 1).padStart(2, "0")}</span>
                      )}
                    </td>
                    <td className="p-2.5 sm:p-3 max-w-[110px] sm:max-w-[220px]">
                      {blindGradingMode ? (
                        <div>
                          <p className="font-mono font-semibold text-amber-700 dark:text-amber-300 truncate text-[11px] sm:text-xs">
                            Studente {getSubmissionBlindCode(sub)}
                          </p>
                          <p className="hidden sm:block text-[10px] text-slate-500 dark:text-[#6F7B91] font-mono truncate mt-0.5">
                            Identità cieca GDPR
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-[#F3F5F8] truncate text-[11px] sm:text-xs">
                            {sub.Nome || "Anonimo"}
                          </p>
                          {isZeroPiiSubmission(sub) ? (
                            <p className="hidden sm:flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-300/90 font-mono truncate mt-0.5">
                              <KeyRound className="w-2.5 h-2.5 shrink-0" />
                              <span>Pseudonimizzazione · {extractZeroPiiCodeFromEntity(sub) || getSubmissionBlindCode(sub)}</span>
                            </p>
                          ) : (
                            <p className="hidden sm:block text-[10px] text-slate-600 dark:text-[#8E9AAE] truncate mt-0.5">{sub.Email}</p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5 sm:p-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono">
                        <span
                          className={`font-semibold ${
                            sub.Tipo === "Quiz" ? "text-emerald-700 dark:text-emerald-300" : "text-[#9A6B20] dark:text-[#D4A55A]"
                          }`}
                        >
                          {sub.Tipo}
                        </span>
                        {sub.Pin && (
                          <span className="text-slate-700 dark:text-[#C6D0DF] tabular-nums">
                            · PIN {sub.Pin}
                          </span>
                        )}
                        {meta?.resolvedClass && meta.resolvedClass !== UNSPECIFIED_CLASS_LABEL && (
                          <span className="text-sky-700 dark:text-sky-300 font-semibold">
                            · {meta.resolvedClass}
                          </span>
                        )}
                        {sub.Soluzioni_Differite ? (
                          <span
                            className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium"
                            title="Soluzioni ancora bloccate per lo studente (rilascio differito)"
                          >
                            · <Lock className="w-3 h-3" /> Differite
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-[#6F7B91] mt-1 whitespace-nowrap font-mono tabular-nums">
                        {formatItalianDateTime(sub.Timestamp, "date_short", "N/D")}
                        <span className="hidden sm:inline">
                          {" "}
                          {formatItalianDateTime(sub.Timestamp, "time", "")}
                        </span>
                      </p>
                    </td>
                    <td className={`p-2.5 sm:p-3 text-center font-mono font-bold text-xs sm:text-sm tabular-nums ${gradeTone}`}>
                      <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                        <span>{subGradeLabel}</span>
                        {meta?.objectiveScoreLabel && (
                          <span
                            className="text-[11px] font-mono font-normal text-slate-600 dark:text-[#8E9AAE] whitespace-nowrap"
                            title={`Quesiti oggettivi corretti: ${meta.objectiveScoreLabel}`}
                          >
                            ({meta.objectiveScoreLabel})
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
                          className="block mx-auto mt-1 px-2 py-0.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/35 text-[10px] rounded-md font-sans font-semibold cursor-pointer transition-colors"
                          title="Discrepanza rilevata tra i punteggi delle risposte e il voto registrato. Clicca per ricalcolare."
                        >
                          {recalculatingId === sub.id ? "Ricalcolo..." : "Ricalcola voto"}
                        </button>
                      )}
                      {pendingOpen > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectSubmission(sub);
                          }}
                          className="block mx-auto mt-1 px-2 py-0.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[10px] rounded-md font-sans font-medium cursor-pointer transition-colors"
                          title={`${pendingOpen} domanda/e aperta/e in attesa di valutazione.`}
                        >
                          {pendingOpen} aperte da valutare
                        </button>
                      )}
                    </td>
                    <td
                      className="p-2.5 sm:p-3 text-center font-mono tabular-nums text-slate-600 dark:text-[#A3AFBF] text-[11px] sm:text-xs"
                      title={sub.Autovalutazione || undefined}
                    >
                      {formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text}
                    </td>
                    <td className="p-2.5 sm:p-3 text-center">
                      {totalViolations > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-mono tabular-nums text-xs font-semibold">
                          <span>{totalViolations}</span>
                          <span className="text-[10px] font-sans font-normal text-amber-700/90 dark:text-amber-300/80">segn.</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center text-emerald-700 dark:text-emerald-400" title="Nessuna anomalia rilevata">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </td>
                    <td className="p-2 sm:p-3 text-right">
                      <div className="flex justify-end items-center gap-1.5">
                        {confirmDeleteId === sub.id ? (
                          <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-500/35 p-1 rounded-lg animate-fadeIn">
                            <span className="text-[10px] text-rose-800 dark:text-rose-200 font-semibold px-1.5 select-none">
                              Eliminare?
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteSubmission(sub.id)}
                              className="px-2 py-1 bg-rose-500 hover:bg-rose-400 text-[#0B0F17] font-bold text-[10px] rounded-md transition-colors cursor-pointer select-none"
                            >
                              Sì
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-slate-100 dark:bg-[#161E2E] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-700 dark:text-[#C6D0DF] font-medium text-[10px] rounded-md transition-colors cursor-pointer select-none"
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
                              className="p-1.5 bg-slate-100 dark:bg-[#161E2E] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-600 dark:text-[#A3AFBF] hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer border border-[#E2DFD6] dark:border-white/[0.08]"
                              title="Stampa scheda valutazione A4 / PDF"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectSubmission(sub)}
                              className="px-2.5 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Esamina
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sub.id)}
                              className="text-rose-700 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 p-1.5 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-lg transition-colors cursor-pointer"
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
