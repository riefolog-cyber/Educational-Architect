import React, { Suspense } from "react";
import {
  Archive,
  Award,
  BarChart2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Layers,
  Printer,
  RefreshCw,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import type { AiModalPrefill, ExamSummary, SavedSubmission } from "../types";
import type { ExamLibraryItem } from "../utils/examLibrary";
import {
  formatItalianDateTime,
  formatSelfAssessmentDisplay,
  parseFlexibleTimestampMs,
} from "../utils";
import { getSubmissionBlindCode } from "../utils/privacyPseudonym";
import { formatSubmissionEmailOrCode } from "../utils/zeroPiiRoster";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import type { TeacherSubmissionMetaLite } from "./TeacherByStudentTab";

const ExamItemAnalysisPanel = lazyWithRetry(() => import("./ExamItemAnalysisPanel"), "item_analysis");

export interface TeacherByExamTabProps {
  filteredExamSummaries: ExamSummary[];
  loadingSubmissions: boolean;
  expandedExamKeys: Set<string>;
  toggleExamExpanded: (examKey: string) => void;
  copiedExamPin: string | null;
  onCopyPin: (pin: string, e: React.MouseEvent) => void;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  blindGradingMode: boolean;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  filterStatus: "all" | "unvalidated" | "pending_nv" | "violations" | "attention";
  matchesStatusFilter: (sub: SavedSubmission) => boolean;
  examRosterSort: "grade_desc" | "grade_asc" | "name_asc" | "recent";
  setExamRosterSort: React.Dispatch<React.SetStateAction<"grade_desc" | "grade_asc" | "name_asc" | "recent">>;
  bulkUnlockingDeferred: boolean;
  isExportingZip: boolean;
  confirmDeleteExamKey: string | null;
  setConfirmDeleteExamKey: React.Dispatch<React.SetStateAction<string | null>>;
  isDeletingExamGroup: string | null;
  confirmDeleteId: string | null;
  setConfirmDeleteId: React.Dispatch<React.SetStateAction<string | null>>;
  getAuthHeaders: (extra?: Record<string, string>) => Promise<Record<string, string>>;
  library: ExamLibraryItem[];
  onReuseExam: (exam: ExamSummary) => void;
  onBulkUnlockDeferred: (subs: SavedSubmission[]) => void;
  onOpenRegisterExport: (scope: { submissions: SavedSubmission[]; scopeLabel: string; filenameBase: string }) => void;
  onExportSingleExamCSV: (exam: ExamSummary) => void;
  onOpenPrintableLedger: (scope: { submissions: SavedSubmission[]; examTitle: string; pin: string }) => void;
  onExportZip: (subs: SavedSubmission[], filenamePrefix: string) => void;
  onDeleteExamGroup: (exam: ExamSummary) => void;
  onGenerateRecoveryExam: (prefill: AiModalPrefill) => void;
  onPrintSubmission: (sub: SavedSubmission) => void;
  onInspectSubmissionWithScope: (sub: SavedSubmission, orderedIds: string[]) => void;
  onExportPDF: (sub: SavedSubmission) => void;
  onDeleteSubmissionDirectly: (id: string) => void;
}

const safeTimeMs = (raw?: string | number | null): number => parseFlexibleTimestampMs(raw) ?? 0;

const TeacherByExamTab: React.FC<TeacherByExamTabProps> = ({
  filteredExamSummaries,
  loadingSubmissions,
  expandedExamKeys,
  toggleExamExpanded,
  copiedExamPin,
  onCopyPin,
  submissionMetaMap,
  blindGradingMode,
  displaySubmissionGrade,
  filterStatus,
  matchesStatusFilter,
  examRosterSort,
  setExamRosterSort,
  bulkUnlockingDeferred,
  isExportingZip,
  confirmDeleteExamKey,
  setConfirmDeleteExamKey,
  isDeletingExamGroup,
  confirmDeleteId,
  setConfirmDeleteId,
  getAuthHeaders,
  library,
  onReuseExam,
  onBulkUnlockDeferred,
  onOpenRegisterExport,
  onExportSingleExamCSV,
  onOpenPrintableLedger,
  onExportZip,
  onDeleteExamGroup,
  onGenerateRecoveryExam,
  onPrintSubmission,
  onInspectSubmissionWithScope,
  onExportPDF,
  onDeleteSubmissionDirectly,
}) => {
  const totalStudents = filteredExamSummaries.reduce((acc, e) => acc + e.totalStudents, 0);
  const totalPass = filteredExamSummaries.reduce((acc, e) => acc + e.passedCount, 0);
  const totalGraded = filteredExamSummaries.reduce((acc, e) => acc + e.passedCount + e.failedCount, 0);

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Summary Statistical Metric Cards for Exams */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Layers className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
            <span>Prove Distinte</span>
          </div>
          <p className="text-xl font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
            {filteredExamSummaries.length}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Consegne Totali</span>
          </div>
          <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1 tabular-nums">
            {totalStudents}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <BarChart2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
            <span>Media Alunni / Prova</span>
          </div>
          <p className="text-xl font-display font-extrabold text-[#4338CA] dark:text-[#C7D2FE] mt-1 tabular-nums">
            {(totalStudents / Math.max(1, filteredExamSummaries.length)).toFixed(1)}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Tasso Sufficienze Totale</span>
          </div>
          <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
            {totalGraded > 0 ? `${Math.round((totalPass / totalGraded) * 100)}%` : "—"}
          </p>
        </div>
      </div>

      {/* Exams List */}
      {loadingSubmissions ? (
        <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
          <div className="flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
            <span>Raggruppamento delle verifiche in corso...</span>
          </div>
        </div>
      ) : filteredExamSummaries.length === 0 ? (
        <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs italic bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
          Nessuna prova corrisponde ai filtri di ricerca impostati.
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredExamSummaries.map((exam) => {
            const isExpanded = expandedExamKeys.has(exam.key);
            const deferredExamSubs = exam.submissions.filter((s) => !!s.Soluzioni_Differite);
            const pendingNvCount = exam.submissions.filter((s) => submissionMetaMap.get(s.id)?.isPending).length;
            const firstMs = safeTimeMs(exam.firstDate);
            const latestMs = safeTimeMs(exam.latestDate);
            const isMultiDay =
              firstMs > 0 && latestMs > 0 && new Date(firstMs).toDateString() !== new Date(latestMs).toDateString();

            return (
              <div
                key={exam.key}
                className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/35 rounded-2xl transition-all overflow-hidden"
              >
                {/* Exam Group Header */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleExamExpanded(exam.key)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      toggleExamExpanded(exam.key);
                    }
                  }}
                  className="p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 cursor-pointer hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {exam.pin && exam.pin !== "—" ? (
                        <button
                          type="button"
                          onClick={(e) => onCopyPin(exam.pin, e)}
                          title="Clicca per copiare il PIN negli appunti"
                          className="group px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-blue-500/12 hover:bg-blue-500/22 text-blue-700 dark:text-blue-300 border border-blue-500/30 flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          <span>PIN: {exam.pin}</span>
                          {copiedExamPin === exam.pin ? (
                            <span className="flex items-center gap-1 text-[10px] text-blue-700 dark:text-blue-400 font-sans">
                              <Check className="w-3 h-3" />
                              <span>Copiato!</span>
                            </span>
                          ) : (
                            <Copy className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                          )}
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-[#1B222D] border border-slate-200/80 dark:border-white/5">
                          Senza PIN
                        </span>
                      )}

                      <span
                        className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                          exam.tipo === "Quiz"
                            ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20"
                            : exam.tipo === "Workbook"
                            ? "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25"
                            : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {exam.tipo}
                      </span>

                      {pendingNvCount > 0 && (
                        <span
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35"
                          title={`${pendingNvCount} consegna/e in stato N.V. in questa prova`}
                        >
                          ⚠️ {pendingNvCount} N.V.
                        </span>
                      )}
                      {deferredExamSubs.length > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          🔒 {deferredExamSubs.length} differite
                        </span>
                      )}

                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                        Ultima consegna: {formatItalianDateTime(exam.latestDate, "date_alle_time", "N/D")}
                      </span>
                    </div>

                    <h4 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base tracking-tight">
                      {exam.title}
                    </h4>

                    {isMultiDay && (
                      <span className="text-[10px] text-amber-700/90 dark:text-amber-300/80 font-mono">
                        Sessione distribuita su più giorni
                      </span>
                    )}
                  </div>

                  {/* Key Metrics on the card */}
                  <div className="flex items-center gap-3 sm:gap-4 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 border-slate-200/80 dark:border-white/5 pt-2 lg:pt-0">
                    <div className="text-left sm:text-center">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Studenti</span>
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                        {exam.totalStudents} alunni
                      </span>
                    </div>

                    <div className="text-left sm:text-center">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Media Prova</span>
                      <span className="font-extrabold text-blue-700 dark:text-blue-400 text-xs sm:text-sm font-display">
                        {exam.averageGradeFormatted}
                      </span>
                    </div>

                    <div className="text-left sm:text-center">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Sufficienze</span>
                      <span
                        className={`font-bold text-xs ${
                          exam.passedCount + exam.failedCount === 0
                            ? "text-slate-600 dark:text-slate-400"
                            : exam.passRate >= 70
                            ? "text-blue-700 dark:text-blue-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {exam.passedCount + exam.failedCount > 0
                          ? `${exam.passedCount}/${exam.passedCount + exam.failedCount} (${exam.passRate}%)`
                          : "N.V."}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReuseExam(exam);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                        title="Clona e ricarica questa verifica nell'editor per riproporla a un'altra classe o con un nuovo PIN"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                        <span className="hidden sm:inline">Riusa Traccia</span>
                      </button>

                      {deferredExamSubs.length > 0 && (
                        <button
                          type="button"
                          disabled={bulkUnlockingDeferred}
                          onClick={(e) => {
                            e.stopPropagation();
                            onBulkUnlockDeferred(deferredExamSubs);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500 text-amber-800 dark:text-amber-200 hover:text-slate-950 border border-amber-500/40 text-xs font-bold rounded-xl transition-all cursor-pointer disabled:opacity-40"
                          title={`Sblocca e pubblica subito le soluzioni differite per tutte le ${deferredExamSubs.length} consegne di questa prova`}
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Sblocca ({deferredExamSubs.length})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRegisterExport({
                            submissions: exam.submissions,
                            scopeLabel: `${exam.title}${exam.pin !== "—" ? ` · PIN ${exam.pin}` : ""}`,
                            filenameBase: exam.pin !== "—" ? `registro_pin_${exam.pin}` : `registro_${exam.title}`,
                          });
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-500/15 hover:bg-blue-500 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/35 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                        title="Esporta voti formattati per Argo DidUP, ClasseViva o Axios con arrotondamento personalizzato"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Argo / CV</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportSingleExamCSV(exam);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                        title="Esporta il tabellone completo di questa singola prova in CSV per il registro elettronico"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">CSV Prova</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPrintableLedger({
                            submissions: exam.submissions,
                            examTitle: exam.title,
                            pin: exam.pin,
                          });
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-600/20 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                        title="Apri il Tabellone Scrutinio A4 (anteprima, stampa diretta e download PDF con firma docente)"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Tabellone PDF</span>
                      </button>

                      <button
                        type="button"
                        disabled={isExportingZip}
                        onClick={(e) => {
                          e.stopPropagation();
                          const zipName = `verifiche_${exam.title}_pin_${exam.pin}`;
                          onExportZip(exam.submissions, zipName);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-40"
                        title={`Scarica tutti i ${exam.submissions.length} PDF individuali di questa prova in un unico archivio compresso ZIP per il registro elettronico`}
                      >
                        <Archive className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                        <span className="hidden sm:inline">ZIP di Classe ({exam.submissions.length})</span>
                        <span className="sm:hidden">ZIP ({exam.submissions.length})</span>
                      </button>

                      {/* Delete Exam Group Button with confirmation */}
                      {confirmDeleteExamKey === exam.key ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5 bg-red-50 dark:bg-red-950/90 border border-red-500/40 p-1 rounded-xl animate-fadeIn"
                        >
                          <span className="text-[10px] text-red-800 dark:text-red-200 font-bold px-1.5 whitespace-nowrap">
                            Eliminare {exam.totalStudents} {exam.totalStudents === 1 ? "consegna" : "consegne"}?
                          </span>
                          <button
                            type="button"
                            disabled={isDeletingExamGroup === exam.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteExamGroup(exam);
                            }}
                            className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white font-bold text-[10px] rounded-lg transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1 shadow-sm"
                          >
                            {isDeletingExamGroup === exam.key ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            <span>Sì, elimina</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDeletingExamGroup === exam.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteExamKey(null);
                            }}
                            className="px-2 py-1 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] rounded-lg transition-colors cursor-pointer"
                          >
                            Annulla
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteExamKey(exam.key);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 border border-red-500/20 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                          title={`Elimina questa prova ("${exam.title}") e tutte le relative ${exam.totalStudents} consegne`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Elimina Gruppo</span>
                        </button>
                      )}

                      <div className="p-1.5 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expanded Roster for this Exam */}
                {isExpanded && (
                  <div className="p-4 bg-white dark:bg-[#131820]/70 border-t border-slate-200/80 dark:border-white/5 space-y-3 animate-fadeIn">
                    <Suspense fallback={null}>
                      <ExamItemAnalysisPanel
                        submissions={exam.submissions}
                        examTitle={exam.title}
                        blindGradingMode={blindGradingMode}
                        getAuthHeaders={getAuthHeaders}
                        libraryExams={library}
                        onGenerateRecoveryExam={onGenerateRecoveryExam}
                      />
                    </Suspense>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/5 pb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                          <span>Elenco Studenti che hanno svolto questa prova ({exam.submissions.length})</span>
                        </p>
                        {examRosterSort === "grade_desc" && (
                          <span className="text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-400">
                            Ordinati per Voto IA decrescente (10 → 1)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[10px] flex-wrap justify-between sm:justify-end">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-600 dark:text-slate-400">Ordina:</span>
                          <select
                            aria-label="Ordina consegne della prova"
                            value={examRosterSort}
                            onChange={(e) => setExamRosterSort(e.target.value as any)}
                            className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-900 dark:text-[#F3F5F8] text-[10px] rounded-lg px-2 py-0.5 outline-none font-medium cursor-pointer"
                          >
                            <option value="grade_desc">Voto IA decrescente (10 → 1)</option>
                            <option value="grade_asc">Voto IA crescente (1 → 10)</option>
                            <option value="name_asc">Nome studente (A–Z)</option>
                            <option value="recent">Consegna recente</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400 border-l border-[#DCE2EC] dark:border-white/10 pl-3">
                          <span>
                            Max: <b className="text-blue-700 dark:text-blue-300">{exam.highestGrade}</b>
                          </span>
                          <span>•</span>
                          <span>
                            Min: <b className="text-amber-700 dark:text-amber-300">{exam.lowestGrade}</b>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200/80 dark:border-white/5 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-[#0C0F14] text-slate-600 dark:text-slate-400 uppercase tracking-wider font-bold text-[9px] border-b border-slate-200/80 dark:border-white/5 select-none">
                            <th className="p-2 text-center w-12">#</th>
                            <th
                              onClick={() => setExamRosterSort((prev) => (prev === "name_asc" ? "grade_desc" : "name_asc"))}
                              className="p-2 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                              title="Clicca per ordinare per nome studente"
                            >
                              <span className="inline-flex items-center gap-1">
                                <span>Studente</span>
                                {examRosterSort === "name_asc" && (
                                  <span className="text-blue-700 dark:text-blue-400 font-bold">↓</span>
                                )}
                              </span>
                            </th>
                            <th
                              onClick={() =>
                                setExamRosterSort((prev) => (prev === "grade_desc" ? "grade_asc" : "grade_desc"))
                              }
                              className="p-2 text-center cursor-pointer hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                              title="Clicca per invertire ordinamento Voto IA"
                            >
                              <span className="inline-flex items-center gap-1 justify-center">
                                <span>Voto IA</span>
                                {examRosterSort === "grade_desc" && (
                                  <span className="text-blue-700 dark:text-blue-400 font-bold">↓</span>
                                )}
                                {examRosterSort === "grade_asc" && (
                                  <span className="text-blue-700 dark:text-blue-400 font-bold">↑</span>
                                )}
                              </span>
                            </th>
                            <th className="p-2 text-center">Autoval.</th>
                            <th className="p-2 text-center">Integrità</th>
                            <th
                              onClick={() => setExamRosterSort("recent")}
                              className="p-2 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                              title="Clicca per ordinare per orario di consegna"
                            >
                              <span className="inline-flex items-center gap-1">
                                <span>Orario Consegna</span>
                                {examRosterSort === "recent" && (
                                  <span className="text-blue-700 dark:text-blue-400 font-bold">↓</span>
                                )}
                              </span>
                            </th>
                            <th className="p-2 text-right">Azioni</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 bg-slate-50/80 dark:bg-[#0C0F14]/40">
                          {(() => {
                            const visibleExamSubs =
                              filterStatus === "all"
                                ? exam.submissions
                                : exam.submissions.filter((s) => matchesStatusFilter(s));
                            const sortedExamSubs = [...visibleExamSubs].sort((a, b) => {
                              if (examRosterSort === "grade_desc") {
                                const gradeA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                const gradeB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                if (gradeB !== gradeA) return gradeB - gradeA;
                                return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                              }
                              if (examRosterSort === "grade_asc") {
                                const rawA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                const rawB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                const gradeA = rawA < 0 ? 99 : rawA;
                                const gradeB = rawB < 0 ? 99 : rawB;
                                if (gradeA !== gradeB) return gradeA - gradeB;
                                return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                              }
                              if (examRosterSort === "name_asc") {
                                if (blindGradingMode) {
                                  return getSubmissionBlindCode(a).localeCompare(getSubmissionBlindCode(b));
                                }
                                return (a.Nome || "").localeCompare(b.Nome || "");
                              }
                              return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                            });
                            const orderedIds = sortedExamSubs.map((s) => s.id);
                            return sortedExamSubs.map((sub, sIdx) => {
                              const meta = submissionMetaMap.get(sub.id);
                              const violations =
                                meta?.totalViolations ??
                                (sub.AntiCopia_TabSwitch || 0) +
                                  (sub.AntiCopia_IncollaBloccato || 0) +
                                  (sub.AntiCopia_SchermoDiviso || 0);
                              const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                              return (
                                <tr key={sub.id} className="hover:bg-slate-900/[0.04] dark:hover:bg-white/5 transition-colors">
                                  <td className="p-2 text-center font-mono font-bold text-xs tabular-nums">
                                    {examRosterSort === "grade_desc" ? (
                                      sIdx === 0 ? (
                                        <span className="text-[#4338CA] dark:text-[#818CF8] font-extrabold" title="1° Posto">
                                          1°
                                        </span>
                                      ) : sIdx === 1 ? (
                                        <span className="text-slate-700 dark:text-[#C6D0DF] font-extrabold" title="2° Posto">
                                          2°
                                        </span>
                                      ) : sIdx === 2 ? (
                                        <span className="text-[#4338CA]/90 dark:text-[#818CF8]/80 font-extrabold" title="3° Posto">
                                          3°
                                        </span>
                                      ) : (
                                        <span className="text-slate-500 dark:text-[#6F7B91]">{sIdx + 1}</span>
                                      )
                                    ) : (
                                      <span className="text-slate-500 dark:text-[#6F7B91]">{sIdx + 1}</span>
                                    )}
                                  </td>
                                  <td className="p-2">
                                    {blindGradingMode ? (
                                      <span className="font-mono font-bold text-[#4338CA] dark:text-[#818CF8]">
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

export default TeacherByExamTab;
