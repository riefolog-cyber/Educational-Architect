import React from "react";
import {
  Award,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode,
  FileText,
  Printer,
  RefreshCw,
  Users,
} from "lucide-react";
import type { SavedSubmission, StudentSummary } from "../types";
import {
  formatItalianDateTime,
  formatSelfAssessmentDisplay,
  parseFlexibleTimestampMs,
} from "../utils";
import { getStudentRosterBlindCode } from "../utils/privacyPseudonym";
import StudentProgressSparkline from "./StudentProgressSparkline";

export interface TeacherSubmissionMetaLite {
  displayGrade: string;
  numericGrade: number;
  pendingOpen: number;
  isPending: boolean;
  hasDiscrepancy: boolean;
  totalViolations: number;
  examTitle: string;
  timestampMs: number;
  resolvedClass: string;
  objectiveCorrect: number;
  objectiveTotal: number;
  objectiveScoreLabel: string;
}

export interface TeacherByStudentTabProps {
  filteredStudentSummaries: StudentSummary[];
  loadingSubmissions: boolean;
  expandedStudentKey: string | null;
  setExpandedStudentKey: React.Dispatch<React.SetStateAction<string | null>>;
  studentSortBy: "highest_avg" | "lowest_avg" | "most_tests" | "name_asc" | "recent";
  blindGradingMode: boolean;
  filterStatus: "all" | "unvalidated" | "pending_nv" | "violations" | "attention";
  matchesStatusFilter: (sub: SavedSubmission) => boolean;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  onSelectSubmissionById: (id: string) => void;
  onInspectSubmission: (sub: SavedSubmission) => void;
  onPrintSubmission: (sub: SavedSubmission) => void;
  onExportPDF: (sub: SavedSubmission) => void;
}

const safeTimeMs = (raw?: string | null): number => parseFlexibleTimestampMs(raw) ?? 0;

const TeacherByStudentTab: React.FC<TeacherByStudentTabProps> = ({
  filteredStudentSummaries,
  loadingSubmissions,
  expandedStudentKey,
  setExpandedStudentKey,
  studentSortBy,
  blindGradingMode,
  filterStatus,
  matchesStatusFilter,
  submissionMetaMap,
  displaySubmissionGrade,
  onSelectSubmissionById,
  onInspectSubmission,
  onPrintSubmission,
  onExportPDF,
}) => {
  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Summary Statistical Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Studenti Unici</span>
          </div>
          <p className="text-xl font-display font-extrabold text-slate-900 dark:text-white mt-1">
            {filteredStudentSummaries.length}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <FileText className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
            <span>Prove Svolte Totali</span>
          </div>
          <p className="text-xl font-display font-extrabold text-[#4338CA] dark:text-[#C7D2FE] mt-1 tabular-nums">
            {filteredStudentSummaries.reduce((acc, s) => acc + s.totalTests, 0)}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <BarChart2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
            <span>Media Prove / Alunno</span>
          </div>
          <p className="text-xl font-display font-extrabold text-amber-700 dark:text-amber-300 mt-1">
            {(
              filteredStudentSummaries.reduce((acc, s) => acc + s.totalTests, 0) /
              Math.max(1, filteredStudentSummaries.length)
            ).toFixed(1)}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
            <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Alunni Pluri-Prova (≥2)</span>
          </div>
          <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
            {filteredStudentSummaries.filter((s) => s.totalTests >= 2).length}
          </p>
        </div>
      </div>

      {/* Student Cards List */}
      {loadingSubmissions ? (
        <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
          <div className="flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
            <span>Aggregazione dati studenti dal registro in corso...</span>
          </div>
        </div>
      ) : filteredStudentSummaries.length === 0 ? (
        <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs italic bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
          Nessuno studente corrisponde ai filtri di ricerca impostati.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStudentSummaries.map((stu, sIdx) => {
            const isExpanded = expandedStudentKey === stu.key;
            const initials = (stu.name || "S")
              .split(" ")
              .map((p) => p[0])
              .slice(0, 2)
              .join("")
              .toUpperCase();

            return (
              <div
                key={stu.key}
                className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 rounded-2xl transition-colors overflow-hidden"
              >
                {/* Main Student Summary Row */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedStudentKey(isExpanded ? null : stu.key)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setExpandedStudentKey(isExpanded ? null : stu.key);
                    }
                  }}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
                >
                  <div className="flex items-center gap-3">
                    {/* Avatar circle with ranking */}
                    <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-blue-700 dark:text-blue-400 font-bold font-mono text-xs flex items-center justify-center shrink-0 tabular-nums">
                      {studentSortBy === "highest_avg" ? (
                        sIdx < 3 ? `#${sIdx + 1}` : blindGradingMode ? `#${sIdx + 1}` : initials
                      ) : blindGradingMode ? (
                        "#"
                      ) : (
                        initials
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-slate-900 dark:text-[#F3F5F8] text-xs sm:text-sm">
                          {blindGradingMode
                            ? `Studente ${getStudentRosterBlindCode(stu.email || stu.key)}`
                            : stu.name}
                        </p>
                        {studentSortBy === "highest_avg" && sIdx < 3 && (
                          <span className="text-[11px] font-mono font-semibold text-[#4338CA] dark:text-[#818CF8] tabular-nums">
                            {sIdx + 1}° per media
                          </span>
                        )}
                        <span className="text-slate-500 dark:text-[#6F7B91] text-xs" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-600 dark:text-[#8E9AAE] text-xs tabular-nums">
                          {stu.totalTests} {stu.totalTests === 1 ? "prova svolta" : "prove svolte"}
                        </span>
                        {stu.classes && stu.classes.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            {stu.classes.map((cls) => (
                              <span
                                key={cls}
                                className="px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25 text-[10px] font-mono font-bold uppercase"
                              >
                                {cls}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] mt-0.5 font-mono">
                        {blindGradingMode
                          ? "Identità anonimizzata (GDPR)"
                          : stu.isZeroPii && stu.zeroPiiCode
                          ? `Pseudonimizzazione · ${stu.zeroPiiCode}`
                          : stu.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:gap-4 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 border-slate-200/80 dark:border-white/5 pt-2 sm:pt-0">
                    <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                      {stu.quizCount > 0 && (
                        <span className="text-blue-700 dark:text-blue-400 font-medium">{stu.quizCount} Quiz</span>
                      )}
                      {stu.quizCount > 0 && stu.workbookCount > 0 && (
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                      )}
                      {stu.workbookCount > 0 && (
                        <span className="text-[#4338CA] dark:text-[#818CF8] font-medium">
                          {stu.workbookCount} Workbook
                        </span>
                      )}
                      {stu.uniquePins.length > 0 && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-slate-600 dark:text-slate-400 text-[11px]">
                            PIN: {stu.uniquePins.join(", ")}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Inline Compact Grade Trajectory Sparkline */}
                    <StudentProgressSparkline samples={stu.gradeSamples} variant="compact" />

                    {/* Average Grade */}
                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Media Voti</span>
                      <span className="font-extrabold text-blue-700 dark:text-blue-400 text-xs sm:text-sm font-display">
                        {stu.averageGradeFormatted}
                        {stu.trend && stu.trend.dir !== "same" && (
                          <span
                            title={`Andamento: ${stu.trend.delta > 0 ? "+" : ""}${stu.trend.delta.toFixed(1)} rispetto alla prima prova`}
                            className={`ml-1 text-[11px] font-bold ${
                              stu.trend.dir === "up"
                                ? "text-blue-700 dark:text-blue-400"
                                : "text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {stu.trend.dir === "up" ? "▲" : "▼"}
                          </span>
                        )}
                      </span>
                    </div>

                    {/* Toggle chevron */}
                    <div className="p-1 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </div>

                {/* Accordion: Specific Tests Completed by this Student */}
                {isExpanded && (
                  <div className="p-3.5 sm:p-4 bg-white/90 dark:bg-[#131820]/60 border-t border-slate-200/80 dark:border-white/5 space-y-2.5 animate-fadeIn">
                    <StudentProgressSparkline
                      samples={stu.gradeSamples}
                      variant="expanded"
                      onSelectSubmissionId={onSelectSubmissionById}
                    />
                    <p className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 tracking-wider flex items-center gap-1.5">
                      <FileCode className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                      <span>Tutte le {stu.submissions.length} prove completate da questo studente:</span>
                    </p>

                    <div className="grid grid-cols-1 gap-2">
                      {(filterStatus === "all"
                        ? [...stu.submissions]
                        : stu.submissions.filter((s) => matchesStatusFilter(s))
                      )
                        .sort((a, b) => {
                          const gradeA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                          const gradeB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                          if (gradeB !== gradeA) return gradeB - gradeA;
                          return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                        })
                        .map((sub, idx) => {
                          const meta = submissionMetaMap.get(sub.id);
                          const totalViolations =
                            meta?.totalViolations ??
                            (sub.AntiCopia_TabSwitch || 0) +
                              (sub.AntiCopia_IncollaBloccato || 0) +
                              (sub.AntiCopia_SchermoDiviso || 0);
                          const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                          return (
                            <div
                              key={sub.id}
                              className="p-3 bg-slate-50/95 dark:bg-[#0C0F14]/80 border border-slate-200/80 dark:border-white/5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 text-[10px] font-mono flex items-center justify-center font-bold">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                                    sub.Tipo === "Quiz"
                                      ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20"
                                      : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25"
                                  }`}
                                >
                                  {sub.Tipo}
                                </span>
                                {sub.Pin && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 font-mono border border-slate-200/80 dark:border-white/5">
                                    PIN: {sub.Pin}
                                  </span>
                                )}
                                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                  {formatItalianDateTime(sub.Timestamp, "date_alle_time", "N/D")}
                                </span>
                              </div>

                              <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                                <div className="text-left sm:text-right">
                                  <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Voto</span>
                                  <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                                    <span
                                      className={`font-extrabold font-mono text-xs ${
                                        subGradeLabel === "N.V."
                                          ? "text-rose-700 dark:text-rose-400"
                                          : "text-blue-700 dark:text-blue-400"
                                      }`}
                                    >
                                      {subGradeLabel}
                                    </span>
                                    {meta?.objectiveScoreLabel && (
                                      <span
                                        className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-[#1B222D]/90 text-slate-700 dark:text-slate-300 border border-[#DCE2EC] dark:border-white/10 whitespace-nowrap"
                                        title={`Quesiti giusti: ${meta.objectiveScoreLabel}`}
                                      >
                                        {meta.objectiveScoreLabel}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div>
                                  <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Autoval.</span>
                                  <span
                                    className="text-[#4338CA] dark:text-[#818CF8] font-mono text-xs tabular-nums"
                                    title={sub.Autovalutazione || undefined}
                                  >
                                    {formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text}
                                  </span>
                                </div>

                                <div>
                                  <span className="text-[10px] text-slate-600 dark:text-slate-400 block text-center">
                                    Integrità
                                  </span>
                                  {totalViolations > 0 ? (
                                    <span className="px-1.5 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded text-[10px] font-mono">
                                      {totalViolations} segn.
                                    </span>
                                  ) : (
                                    <span className="text-blue-700 dark:text-blue-400 font-mono text-xs font-bold text-center block">
                                      ✓
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 pl-2 border-l border-[#DCE2EC] dark:border-white/10">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onPrintSubmission(sub);
                                    }}
                                    className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                    title="Stampa Scheda Valutazione A4 / PDF"
                                    aria-label="Stampa scheda valutazione A4 o PDF"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onInspectSubmission(sub);
                                    }}
                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold rounded-lg cursor-pointer transition-colors"
                                  >
                                    Esamina
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onExportPDF(sub);
                                    }}
                                    className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                    title="Scarica PDF Esito"
                                    aria-label="Scarica PDF esito"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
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

export default React.memo(TeacherByStudentTab);
