import React from "react";
import {
  Archive,
  Award,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  GraduationCap,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import type { ClassSummary, SavedSubmission } from "../types";
import {
  formatItalianDateTime,
  formatSelfAssessmentDisplay,
  parseFlexibleTimestampMs,
} from "../utils";
import { normalizeClassLabel, UNSPECIFIED_CLASS_LABEL } from "../utils/classGrouping";
import { getSubmissionBlindCode } from "../utils/privacyPseudonym";
import { formatSubmissionEmailOrCode } from "../utils/zeroPiiRoster";
import type { ClassSubmissionSample } from "../utils/classDistribution";
import ClassDistributionCard from "./ClassDistributionCard";
import type { TeacherSubmissionMetaLite } from "./TeacherByStudentTab";

export interface TeacherByClassTabProps {
  filteredClassSummaries: ClassSummary[];
  loadingSubmissions: boolean;
  showClassCompare: boolean;
  setShowClassCompare: React.Dispatch<React.SetStateAction<boolean>>;
  filterClass: string;
  setFilterClass: React.Dispatch<React.SetStateAction<string>>;
  expandedClassKeys: Set<string>;
  toggleClassExpanded: (className: string) => void;
  classAnalyticsSamplesMap: Map<string, ClassSubmissionSample[]>;
  onSelectSubmissionById: (id: string) => void;
  bulkClassEditingKey: string | null;
  setBulkClassEditingKey: React.Dispatch<React.SetStateAction<string | null>>;
  bulkClassInputValue: string;
  setBulkClassInputValue: React.Dispatch<React.SetStateAction<string>>;
  savingBulkClass: boolean;
  onBulkAssignClass: (subs: SavedSubmission[], rawClass: string) => void;
  classRosterSort: "grade_desc" | "grade_asc" | "name_asc" | "recent";
  setClassRosterSort: React.Dispatch<React.SetStateAction<"grade_desc" | "grade_asc" | "name_asc" | "recent">>;
  filterStatus: "all" | "unvalidated" | "pending_nv" | "violations" | "attention";
  matchesStatusFilter: (sub: SavedSubmission) => boolean;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  blindGradingMode: boolean;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  getSubmissionExamTitle: (sub: SavedSubmission) => string;
  isExportingZip: boolean;
  confirmDeleteId: string | null;
  setConfirmDeleteId: React.Dispatch<React.SetStateAction<string | null>>;
  onOpenRegisterExport: (scope: { submissions: SavedSubmission[]; scopeLabel: string; filenameBase: string }) => void;
  onExportSingleClassCSV: (cls: ClassSummary) => void;
  onOpenPrintableLedger: (scope: {
    submissions: SavedSubmission[];
    examTitle: string;
    pin: string;
    filterLabel: string;
  }) => void;
  onExportZip: (subs: SavedSubmission[], filenamePrefix: string) => void;
  onPrintSubmission: (sub: SavedSubmission) => void;
  onInspectSubmissionWithScope: (sub: SavedSubmission, orderedIds: string[]) => void;
  onExportPDF: (sub: SavedSubmission) => void;
  onDeleteSubmissionDirectly: (id: string) => void;
}

const safeTimeMs = (raw?: string | null): number => parseFlexibleTimestampMs(raw) ?? 0;

const TeacherByClassTab: React.FC<TeacherByClassTabProps> = ({
  filteredClassSummaries,
  loadingSubmissions,
  showClassCompare,
  setShowClassCompare,
  filterClass,
  setFilterClass,
  expandedClassKeys,
  toggleClassExpanded,
  classAnalyticsSamplesMap,
  onSelectSubmissionById,
  bulkClassEditingKey,
  setBulkClassEditingKey,
  bulkClassInputValue,
  setBulkClassInputValue,
  savingBulkClass,
  onBulkAssignClass,
  classRosterSort,
  setClassRosterSort,
  filterStatus,
  matchesStatusFilter,
  submissionMetaMap,
  blindGradingMode,
  displaySubmissionGrade,
  getSubmissionExamTitle,
  isExportingZip,
  confirmDeleteId,
  setConfirmDeleteId,
  onOpenRegisterExport,
  onExportSingleClassCSV,
  onOpenPrintableLedger,
  onExportZip,
  onPrintSubmission,
  onInspectSubmissionWithScope,
  onExportPDF,
  onDeleteSubmissionDirectly,
}) => {
  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <GraduationCap className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Classi Rilevate</span>
          </div>
          <p className="text-xl font-display font-extrabold text-slate-900 dark:text-white mt-1">
            {filteredClassSummaries.length}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Users className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
            <span>Consegne Nei Gruppi</span>
          </div>
          <p className="text-xl font-display font-extrabold text-[#4338CA] dark:text-[#C7D2FE] mt-1 tabular-nums">
            {filteredClassSummaries.reduce((acc, c) => acc + c.totalSubmissions, 0)}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Media Sufficienze</span>
          </div>
          <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
            {(() => {
              const totalPass = filteredClassSummaries.reduce((acc, c) => acc + c.passedCount, 0);
              const totalGraded = filteredClassSummaries.reduce(
                (acc, c) => acc + c.passedCount + c.failedCount,
                0
              );
              return totalGraded > 0 ? `${Math.round((totalPass / totalGraded) * 100)}%` : "100%";
            })()}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Voti Convalidati</span>
          </div>
          <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
            {filteredClassSummaries.reduce((acc, c) => acc + c.validatedCount, 0)}
          </p>
        </div>
      </div>

      {/* Cross-class comparative analytics card when >= 2 declared classes exist */}
      {(() => {
        const realClasses = filteredClassSummaries.filter((c) => c.className !== UNSPECIFIED_CLASS_LABEL);
        if (realClasses.length < 2) return null;
        return (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/55 border border-blue-500/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-800 dark:text-blue-200">
                <BarChart2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Confronto tra Classi ({realClasses.length} sezioni)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowClassCompare((v) => !v)}
                className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {showClassCompare ? "Nascondi confronto ▲" : "Mostra confronto ▼"}
              </button>
            </div>
            {showClassCompare && (
              <div className="space-y-2.5">
                {realClasses.map((c) => {
                  const avgPct =
                    c.averageGradeNumber !== null ? Math.min(100, Math.round((c.averageGradeNumber / 10) * 100)) : 0;
                  const validatedPct =
                    c.totalSubmissions > 0 ? Math.round((c.validatedCount / c.totalSubmissions) * 100) : 0;
                  return (
                    <div key={`cmp_${c.className}`} className="grid grid-cols-12 items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setFilterClass(filterClass === c.className ? "All" : c.className)}
                        className="col-span-3 sm:col-span-2 text-left font-mono font-bold text-blue-800 dark:text-blue-200 hover:text-slate-900 dark:hover:text-white truncate cursor-pointer"
                        title={`Filtra registro su ${c.className}`}
                      >
                        {c.className}
                      </button>
                      <div className="col-span-6 sm:col-span-7 h-2.5 bg-white dark:bg-[#131820] rounded-full overflow-hidden border border-slate-200/80 dark:border-white/5">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            (c.averageGradeNumber ?? 0) >= 7.5
                              ? "bg-gradient-to-r from-blue-500 to-blue-400"
                              : (c.averageGradeNumber ?? 0) >= 6
                              ? "bg-gradient-to-r from-[#818CF8] to-blue-400"
                              : "bg-gradient-to-r from-rose-500 to-amber-400"
                          }`}
                          style={{ width: `${avgPct}%` }}
                        />
                      </div>
                      <div className="col-span-3 text-right font-mono text-[11px] flex items-center justify-end gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{c.averageGradeFormatted}</span>
                        <span
                          className={`hidden sm:inline ${
                            c.passRate >= 70
                              ? "text-blue-700 dark:text-blue-400"
                              : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {c.passRate}% suff.
                        </span>
                        <span className="hidden md:inline text-slate-500">· {validatedPct}% conv.</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {loadingSubmissions ? (
        <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
          <div className="flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
            <span>Raggruppamento per classe in corso...</span>
          </div>
        </div>
      ) : filteredClassSummaries.length === 0 ? (
        <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs italic bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
          Nessuna classe corrisponde ai filtri di ricerca impostati.
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredClassSummaries.map((cls) => {
            const isExpanded = expandedClassKeys.has(cls.className);
            const isUnspecified = cls.className === UNSPECIFIED_CLASS_LABEL;
            return (
              <div
                key={cls.className}
                className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/35 rounded-2xl transition-all overflow-hidden"
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleClassExpanded(cls.className)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      toggleClassExpanded(cls.className);
                    }
                  }}
                  className="p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 cursor-pointer hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-3 py-1 rounded-xl text-xs font-mono font-bold border flex items-center gap-1.5 ${
                          isUnspecified
                            ? "bg-slate-100 dark:bg-[#1B222D]/80 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10"
                            : "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-500/35"
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>{cls.className}</span>
                      </span>

                      {cls.quizCount > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20">
                          Quiz: {cls.quizCount}
                        </span>
                      )}
                      {cls.workbookCount > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25">
                          Workbook: {cls.workbookCount}
                        </span>
                      )}
                      {(() => {
                        const classNvCount = cls.submissions.filter(
                          (s) => submissionMetaMap.get(s.id)?.isPending
                        ).length;
                        return classNvCount > 0 ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35">
                            ⚠️ {classNvCount} N.V.
                          </span>
                        ) : null;
                      })()}

                      {cls.uniquePins.slice(0, 4).map((p) => (
                        <span
                          key={p}
                          className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-[#1B222D] text-blue-700 dark:text-blue-300 font-mono border border-slate-200/80 dark:border-white/5"
                        >
                          PIN {p}
                        </span>
                      ))}
                      {cls.uniquePins.length > 4 && (
                        <span className="text-[10px] text-slate-600 dark:text-slate-400 font-mono">
                          +{cls.uniquePins.length - 4} PIN
                        </span>
                      )}
                    </div>

                    {cls.uniqueExamTitles.length > 0 && (
                      <p className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-2xl">
                        Prove svolte:{" "}
                        <span className="text-slate-900 dark:text-white font-medium">
                          {cls.uniqueExamTitles.slice(0, 3).join(" • ")}
                        </span>
                        {cls.uniqueExamTitles.length > 3 ? ` (+${cls.uniqueExamTitles.length - 3})` : ""}
                      </p>
                    )}

                    {cls.latestDate && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Ultima consegna: {formatItalianDateTime(cls.latestDate, "date_alle_time", "N/D")}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 sm:gap-4 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 border-slate-200/80 dark:border-white/5 pt-2 lg:pt-0">
                    <div className="text-left sm:text-center">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Alunni / Consegne</span>
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                        {cls.uniqueStudents} / {cls.totalSubmissions}
                      </span>
                    </div>

                    <div className="text-left sm:text-center">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Media Classe</span>
                      <span className="font-extrabold text-blue-700 dark:text-blue-400 text-xs sm:text-sm font-display">
                        {cls.averageGradeFormatted}
                      </span>
                    </div>

                    <div className="text-left sm:text-center">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Sufficienze</span>
                      <span
                        className={`font-bold text-xs ${
                          cls.passRate >= 70
                            ? "text-blue-700 dark:text-blue-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {cls.passedCount}/{cls.passedCount + cls.failedCount} ({cls.passRate}%)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRegisterExport({
                            submissions: cls.submissions,
                            scopeLabel: `Classe ${cls.className}`,
                            filenameBase: `registro_classe_${cls.className}`,
                          });
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-500/15 hover:bg-blue-500 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/35 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                        title={`Esporta i voti della classe ${cls.className} formattati per Argo DidUP, ClasseViva o Axios`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Argo / CV</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportSingleClassCSV(cls);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                        title={`Esporta il tabellone CSV completo della classe ${cls.className}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">CSV Classe</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPrintableLedger({
                            submissions: cls.submissions,
                            examTitle: `Tabellone Classe ${cls.className}`,
                            pin: "MULTI",
                            filterLabel: `Classe ${cls.className}`,
                          });
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-600/20 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                        title={`Apri il Tabellone Scrutinio A4 della classe ${cls.className} per stampare o scaricare in PDF`}
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Tabellone PDF</span>
                      </button>

                      <button
                        type="button"
                        disabled={isExportingZip}
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportZip(cls.submissions, `verifiche_classe_${cls.className}`);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-40"
                        title={`Scarica tutti i ${cls.submissions.length} PDF di questa classe in un unico archivio ZIP`}
                      >
                        <Archive className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                        <span className="hidden sm:inline">ZIP ({cls.submissions.length})</span>
                      </button>

                      <div className="p-1.5 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-4 bg-white dark:bg-[#131820]/70 border-t border-slate-200/80 dark:border-white/5 space-y-3 animate-fadeIn">
                    {classAnalyticsSamplesMap.has(cls.className) && (
                      <ClassDistributionCard
                        classNameLabel={cls.className}
                        samples={classAnalyticsSamplesMap.get(cls.className)!}
                        onInspectSubmissionId={onSelectSubmissionById}
                      />
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/5 pb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>
                            Elenco Consegne — {cls.className} ({cls.submissions.length})
                          </span>
                        </p>
                        {bulkClassEditingKey === cls.className ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <input
                              type="text"
                              aria-label="Nuova classe da applicare a tutte le consegne del gruppo"
                              list="ea-class-suggestions"
                              value={bulkClassInputValue}
                              onChange={(e) => setBulkClassInputValue(e.target.value.slice(0, 40))}
                              placeholder="Nuova classe (es. 3A)"
                              className="w-32 px-2 py-0.5 bg-slate-50 dark:bg-[#0C0F14] border border-blue-400/50 rounded-lg text-slate-900 dark:text-white text-[11px] font-mono uppercase outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={savingBulkClass || !normalizeClassLabel(bulkClassInputValue)}
                              onClick={() => onBulkAssignClass(cls.submissions, bulkClassInputValue)}
                              className="px-2 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {savingBulkClass ? "Salvo..." : "Applica a tutti"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setBulkClassEditingKey(null);
                                setBulkClassInputValue("");
                              }}
                              className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 text-[10px] cursor-pointer"
                            >
                              Annulla
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setBulkClassEditingKey(cls.className);
                              setBulkClassInputValue(isUnspecified ? "" : cls.className);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-800 dark:text-blue-200 text-[10px] font-semibold cursor-pointer"
                            title="Assegna o unifica in blocco la classe per tutte le consegne di questo gruppo"
                          >
                            {isUnspecified ? "Assegna Classe in blocco" : "Unifica / Rinomina Classe"}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[10px] flex-wrap justify-between sm:justify-end">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-600 dark:text-slate-400">Ordina:</span>
                          <select
                            aria-label="Ordina consegne della classe"
                            value={classRosterSort}
                            onChange={(e) => setClassRosterSort(e.target.value as any)}
                            className="bg-slate-50 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/10 text-slate-900 dark:text-white text-[10px] rounded-lg px-2 py-0.5 outline-none font-medium cursor-pointer"
                          >
                            <option value="recent">Consegna recente</option>
                            <option value="grade_desc">Voto IA decrescente (10 → 1)</option>
                            <option value="grade_asc">Voto IA crescente (1 → 10)</option>
                            <option value="name_asc">Nome studente (A–Z)</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400 border-l border-[#DCE2EC] dark:border-white/10 pl-3">
                          <span>
                            Max: <b className="text-blue-700 dark:text-blue-300">{cls.highestGrade}</b>
                          </span>
                          <span>•</span>
                          <span>
                            Min: <b className="text-amber-700 dark:text-amber-300">{cls.lowestGrade}</b>
                          </span>
                          <span>•</span>
                          <span>
                            Convalidati:{" "}
                            <b className="text-blue-700 dark:text-blue-300">
                              {cls.validatedCount}/{cls.totalSubmissions}
                            </b>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200/80 dark:border-white/5 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-[#0C0F14] text-slate-600 dark:text-slate-400 uppercase tracking-wider font-bold text-[9px] border-b border-slate-200/80 dark:border-white/5 select-none">
                            <th className="p-2 text-center w-10">#</th>
                            <th className="p-2">Studente</th>
                            <th className="p-2">Prova / PIN</th>
                            <th className="p-2 text-center">Voto IA</th>
                            <th className="p-2 text-center">Autoval.</th>
                            <th className="p-2 text-center">Integrità</th>
                            <th className="p-2">Orario Consegna</th>
                            <th className="p-2 text-right">Azioni</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 bg-slate-50/80 dark:bg-[#0C0F14]/40">
                          {(() => {
                            const visibleClassSubs =
                              filterStatus === "all"
                                ? cls.submissions
                                : cls.submissions.filter((s) => matchesStatusFilter(s));
                            const sortedClassSubs = [...visibleClassSubs].sort((a, b) => {
                              if (classRosterSort === "grade_desc") {
                                const gradeA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                const gradeB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                if (gradeB !== gradeA) return gradeB - gradeA;
                                return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                              }
                              if (classRosterSort === "grade_asc") {
                                const rawA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                const rawB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                const gradeA = rawA < 0 ? 99 : rawA;
                                const gradeB = rawB < 0 ? 99 : rawB;
                                if (gradeA !== gradeB) return gradeA - gradeB;
                                return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                              }
                              if (classRosterSort === "name_asc") {
                                if (blindGradingMode) {
                                  return getSubmissionBlindCode(a).localeCompare(getSubmissionBlindCode(b));
                                }
                                return (a.Nome || "").localeCompare(b.Nome || "");
                              }
                              return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                            });
                            const orderedIds = sortedClassSubs.map((s) => s.id);
                            return sortedClassSubs.map((sub, sIdx) => {
                              const meta = submissionMetaMap.get(sub.id);
                              const violations =
                                meta?.totalViolations ??
                                (sub.AntiCopia_TabSwitch || 0) +
                                  (sub.AntiCopia_IncollaBloccato || 0) +
                                  (sub.AntiCopia_SchermoDiviso || 0);
                              const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                              return (
                                <tr
                                  key={sub.id}
                                  className="hover:bg-slate-900/[0.04] dark:hover:bg-white/5 transition-colors"
                                >
                                  <td className="p-2 text-center font-mono font-bold text-xs text-slate-500">
                                    {sIdx + 1}
                                  </td>
                                  <td className="p-2">
                                    {blindGradingMode ? (
                                      <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                                        Studente {getSubmissionBlindCode(sub)}
                                      </span>
                                    ) : (
                                      <div>
                                        <p className="font-semibold text-slate-900 dark:text-[#F3F5F8]">
                                          {sub.Nome || "Anonimo"}
                                        </p>
                                        <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono truncate">
                                          {formatSubmissionEmailOrCode(sub, { prefix: "Pseudonimizzazione · " })}
                                        </p>
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-2">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-mono font-bold ${
                                          sub.Tipo === "Quiz"
                                            ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20"
                                            : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25"
                                        }`}
                                      >
                                        {sub.Tipo}
                                      </span>
                                      {sub.Pin && (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 font-mono border border-slate-200/80 dark:border-white/5">
                                          PIN: {sub.Pin}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate max-w-[180px] mt-0.5">
                                      {meta?.examTitle || getSubmissionExamTitle(sub)}
                                    </p>
                                  </td>
                                  <td
                                    className={`p-2 text-center font-extrabold font-mono text-xs sm:text-sm ${
                                      subGradeLabel === "N.V."
                                        ? "text-rose-700 dark:text-rose-400"
                                        : "text-blue-700 dark:text-blue-400"
                                    }`}
                                  >
                                    <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                                      <span>{subGradeLabel}</span>
                                      {meta?.objectiveScoreLabel && (
                                        <span
                                          className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-[#1B222D]/90 text-slate-700 dark:text-slate-300 border border-[#DCE2EC] dark:border-white/10 whitespace-nowrap"
                                          title={`Quesiti giusti: ${meta.objectiveScoreLabel}`}
                                        >
                                          {meta.objectiveScoreLabel}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td
                                    className="p-2 text-center text-[#4338CA] dark:text-[#818CF8] font-mono text-xs"
                                    title={sub.Autovalutazione || undefined}
                                  >
                                    {formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text}
                                  </td>
                                  <td className="p-2 text-center">
                                    {violations > 0 ? (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                        {violations} segn.
                                      </span>
                                    ) : (
                                      <span className="text-blue-700 dark:text-blue-400 font-bold font-mono">✓</span>
                                    )}
                                  </td>
                                  <td className="p-2 text-slate-600 dark:text-slate-400 text-[10px]">
                                    {formatItalianDateTime(sub.Timestamp, "short", "N/D")}
                                  </td>
                                  <td className="p-2 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => onPrintSubmission(sub)}
                                        className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                        title="Stampa Scheda Valutazione A4 / PDF"
                                        aria-label="Stampa scheda valutazione A4 o PDF"
                                      >
                                        <Printer className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onInspectSubmissionWithScope(sub, orderedIds)}
                                        className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] rounded-lg transition-colors cursor-pointer"
                                      >
                                        Esamina
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onExportPDF(sub)}
                                        className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                        title="Scarica PDF Esito"
                                        aria-label="Scarica PDF esito"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </button>
                                      {confirmDeleteId === sub.id ? (
                                        <div className="flex items-center gap-1 bg-red-50 dark:bg-red-950/60 border border-red-500/40 p-0.5 rounded-lg animate-fadeIn">
                                          <button
                                            type="button"
                                            onClick={() => onDeleteSubmissionDirectly(sub.id)}
                                            className="px-1.5 py-0.5 bg-red-600 hover:bg-red-500 text-white font-bold text-[9px] rounded transition-colors cursor-pointer select-none"
                                            title="Conferma eliminazione"
                                          >
                                            Sì
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteId(null)}
                                            className="px-1.5 py-0.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[9px] rounded transition-colors cursor-pointer select-none"
                                            title="Annulla"
                                          >
                                            No
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(sub.id)}
                                          className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer border border-red-500/20"
                                          title="Elimina questa singola consegna"
                                          aria-label="Elimina questa singola consegna"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default React.memo(TeacherByClassTab);
