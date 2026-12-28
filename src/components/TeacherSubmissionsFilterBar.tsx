import React from "react";
import {
  Award,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  Layers,
  ListOrdered,
  Search,
  Users,
  X,
} from "lucide-react";
import { handleTablistKeyDown } from "../utils/tablistKeyboard";

export type DashboardTabMode = "submissions" | "grouped_exams" | "grouped_classes" | "live_monitor";
export type SubmissionViewMode = "chronological" | "by_student" | "by_exam" | "by_class";
export type SubmissionFilterStatus = "all" | "unvalidated" | "pending_nv" | "violations" | "attention";
export type ChronologicalSortMode = "grade_desc" | "grade_asc" | "recent" | "name_asc" | "violations_desc";
export type StudentSortMode = "highest_avg" | "lowest_avg" | "most_tests" | "name_asc" | "recent";
export type ExamSortMode = "highest_avg" | "recent" | "most_students" | "pin_asc" | "highest_pass_rate";
export type ClassSortMode = "name_asc" | "highest_avg" | "lowest_avg" | "most_students" | "most_submissions";
export type RosterSortMode = "grade_desc" | "grade_asc" | "name_asc" | "recent";

export interface TeacherSubmissionsFilterBarProps {
  dashboardTab: DashboardTabMode;
  setDashboardTab: React.Dispatch<React.SetStateAction<DashboardTabMode>>;
  submissionViewMode: SubmissionViewMode;
  setSubmissionViewMode: React.Dispatch<React.SetStateAction<SubmissionViewMode>>;
  chronologicalSortBy: ChronologicalSortMode;
  setChronologicalSortBy: React.Dispatch<React.SetStateAction<ChronologicalSortMode>>;
  studentSortBy: StudentSortMode;
  setStudentSortBy: React.Dispatch<React.SetStateAction<StudentSortMode>>;
  examSortBy: ExamSortMode;
  setExamSortBy: React.Dispatch<React.SetStateAction<ExamSortMode>>;
  classSortBy: ClassSortMode;
  setClassSortBy: React.Dispatch<React.SetStateAction<ClassSortMode>>;
  examRosterSort: RosterSortMode;
  setExamRosterSort: React.Dispatch<React.SetStateAction<RosterSortMode>>;
  classRosterSort: RosterSortMode;
  setClassRosterSort: React.Dispatch<React.SetStateAction<RosterSortMode>>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  filterType: "All" | "Quiz" | "Workbook";
  setFilterType: React.Dispatch<React.SetStateAction<"All" | "Quiz" | "Workbook">>;
  filterClass: string;
  setFilterClass: React.Dispatch<React.SetStateAction<string>>;
  availableClasses: string[];
  filterStatus: SubmissionFilterStatus;
  setFilterStatus: React.Dispatch<React.SetStateAction<SubmissionFilterStatus>>;
  blindGradingMode: boolean;
  setBlindGradingMode: React.Dispatch<React.SetStateAction<boolean>>;
  totalSubmissionsCount: number;
  filteredSubmissionsCount: number;
  filteredStudentsCount: number;
  filteredExamsCount: number;
  filteredClassesCount: number;
  statusCounts: {
    total: number;
    unvalidated: number;
    pendingNv: number;
    violations: number;
    attention: number;
  };
  deleteNotify: { type: "success" | "error"; message: string } | null;
}

export const TeacherSubmissionsFilterBar: React.FC<TeacherSubmissionsFilterBarProps> = React.memo(({
  dashboardTab,
  setDashboardTab,
  submissionViewMode,
  setSubmissionViewMode,
  chronologicalSortBy,
  setChronologicalSortBy,
  studentSortBy,
  setStudentSortBy,
  examSortBy,
  setExamSortBy,
  classSortBy,
  setClassSortBy,
  examRosterSort,
  setExamRosterSort,
  classRosterSort,
  setClassRosterSort,
  searchQuery,
  setSearchQuery,
  searchInputRef,
  filterType,
  setFilterType,
  filterClass,
  setFilterClass,
  availableClasses,
  filterStatus,
  setFilterStatus,
  blindGradingMode,
  setBlindGradingMode,
  totalSubmissionsCount,
  filteredSubmissionsCount,
  filteredStudentsCount,
  filteredExamsCount,
  filteredClassesCount,
  statusCounts,
  deleteNotify,
}) => {
  return (
    <>
      {/* View Mode Switcher: Cronologico vs Per Studente vs Gruppo per Prove vs Classi */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-1.5 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] rounded-2xl">
        <div
          role="tablist"
          aria-label="Modalità di raggruppamento consegne"
          onKeyDown={handleTablistKeyDown}
          className="flex items-center gap-1 flex-wrap"
        >
          <button
            type="button"
            role="tab"
            aria-selected={submissionViewMode === "chronological" && dashboardTab === "submissions"}
            tabIndex={submissionViewMode === "chronological" && dashboardTab === "submissions" ? 0 : -1}
            onClick={() => {
              setDashboardTab("submissions");
              setSubmissionViewMode("chronological");
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              submissionViewMode === "chronological" && dashboardTab === "submissions"
                ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Tutte le consegne</span>
            <span className="text-[11px] font-mono tabular-nums opacity-75">
              ({filteredSubmissionsCount})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={submissionViewMode === "by_student" && dashboardTab === "submissions"}
            tabIndex={submissionViewMode === "by_student" && dashboardTab === "submissions" ? 0 : -1}
            onClick={() => {
              setDashboardTab("submissions");
              setSubmissionViewMode("by_student");
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              submissionViewMode === "by_student" && dashboardTab === "submissions"
                ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Per studente</span>
            <span className="text-[11px] font-mono tabular-nums opacity-75">
              ({filteredStudentsCount})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={submissionViewMode === "by_exam" || dashboardTab === "grouped_exams"}
            tabIndex={submissionViewMode === "by_exam" || dashboardTab === "grouped_exams" ? 0 : -1}
            onClick={() => {
              setDashboardTab("grouped_exams");
              setSubmissionViewMode("by_exam");
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              submissionViewMode === "by_exam" || dashboardTab === "grouped_exams"
                ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Per prove</span>
            <span className="text-[11px] font-mono tabular-nums opacity-75">
              ({filteredExamsCount})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={submissionViewMode === "by_class" || dashboardTab === "grouped_classes"}
            tabIndex={submissionViewMode === "by_class" || dashboardTab === "grouped_classes" ? 0 : -1}
            onClick={() => {
              setDashboardTab("grouped_classes");
              setSubmissionViewMode("by_class");
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              submissionViewMode === "by_class" || dashboardTab === "grouped_classes"
                ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span>Per classi</span>
            <span className="text-[11px] font-mono tabular-nums opacity-75">
              ({filteredClassesCount})
            </span>
          </button>
        </div>

        {submissionViewMode === "chronological" && (
          <div className="flex items-center gap-2 justify-end px-2">
            <span className="text-xs text-slate-600 dark:text-[#8E9AAE] shrink-0 flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Ordina:</span>
            </span>
            <select
              aria-label="Ordina consegne cronologiche"
              value={chronologicalSortBy}
              onChange={(e) => setChronologicalSortBy(e.target.value as ChronologicalSortMode)}
              className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-900 dark:text-[#F3F5F8] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-400/70 font-medium cursor-pointer"
            >
              <option value="grade_desc">Voto IA decrescente (10 → 1)</option>
              <option value="grade_asc">Voto IA crescente (1 → 10)</option>
              <option value="recent">Consegna più recente</option>
              <option value="name_asc">Nome studente (A–Z)</option>
              <option value="violations_desc">Più segnalazioni anticopia</option>
            </select>
          </div>
        )}

        {submissionViewMode === "by_student" && (
          <div className="flex items-center gap-2 justify-end px-2">
            <span className="text-xs text-slate-600 dark:text-[#8E9AAE] shrink-0 flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Ordina:</span>
            </span>
            <select
              aria-label="Ordina elenco studenti"
              value={studentSortBy}
              onChange={(e) => setStudentSortBy(e.target.value as StudentSortMode)}
              className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-900 dark:text-[#F3F5F8] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-400/70 font-medium cursor-pointer"
            >
              <option value="highest_avg">Media voti decrescente (10 → 1)</option>
              <option value="lowest_avg">Media voti crescente (1 → 10)</option>
              <option value="most_tests">Più prove svolte</option>
              <option value="name_asc">Nome studente (A–Z)</option>
              <option value="recent">Ultima prova recente</option>
            </select>
          </div>
        )}

        {submissionViewMode === "by_exam" && (
          <div className="flex items-center gap-2 justify-end px-2">
            <span className="text-xs text-slate-600 dark:text-[#8E9AAE] shrink-0 flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Ordina:</span>
            </span>
            <select
              aria-label="Ordina elenco prove"
              value={examSortBy}
              onChange={(e) => setExamSortBy(e.target.value as ExamSortMode)}
              className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-900 dark:text-[#F3F5F8] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-400/70 font-medium cursor-pointer"
            >
              <option value="highest_avg">Media voti decrescente</option>
              <option value="recent">Ultima somministrazione</option>
              <option value="most_students">Più partecipanti</option>
              <option value="pin_asc">PIN sessione (crescente)</option>
              <option value="highest_pass_rate">Sufficienze più alte</option>
            </select>
          </div>
        )}

        {submissionViewMode === "by_class" && (
          <div className="flex items-center gap-2 justify-end px-2">
            <span className="text-xs text-slate-600 dark:text-[#8E9AAE] shrink-0 flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Ordina classi:</span>
            </span>
            <select
              aria-label="Ordina elenco classi"
              value={classSortBy}
              onChange={(e) => setClassSortBy(e.target.value as ClassSortMode)}
              className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-900 dark:text-[#F3F5F8] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-400/70 font-medium cursor-pointer"
            >
              <option value="name_asc">Ordine naturale (1A → 5Z)</option>
              <option value="highest_avg">Media voti decrescente</option>
              <option value="lowest_avg">Media voti crescente</option>
              <option value="most_students">Più studenti</option>
              <option value="most_submissions">Più consegne</option>
            </select>
          </div>
        )}
      </div>

      {/* Filter bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-500 dark:text-[#6F7B91] absolute left-3 top-2.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Cerca tra le consegne del registro"
            placeholder={
              blindGradingMode
                ? submissionViewMode === "by_exam"
                  ? "Cerca prova per titolo, PIN sessione o codice anonimo (es. STU-...)..."
                  : submissionViewMode === "by_class"
                  ? "Cerca classe (es. 3A), PIN prova o codice anonimo (es. STU-...)..."
                  : "Cerca per codice anonimo (es. STU-7K4M9P) o PIN prova..."
                : submissionViewMode === "by_exam"
                ? "Cerca prova per titolo, PIN sessione o studente..."
                : submissionViewMode === "by_class"
                ? "Cerca classe (es. 3A), studente, prova o PIN..."
                : submissionViewMode === "by_student"
                ? "Cerca studente per nome, e-mail o PIN prova..."
                : "Cerca studente per nome, classe o e-mail..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (searchQuery) {
                  e.stopPropagation();
                  setSearchQuery("");
                } else {
                  e.currentTarget.blur();
                }
              }
            }}
            className="w-full pl-9 pr-14 py-2 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#6F7B91] outline-none focus:border-blue-400/70 text-xs transition-colors"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                searchInputRef?.current?.focus();
              }}
              className="absolute right-2 top-1.5 p-1 rounded-lg text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.07] dark:hover:bg-white/10 transition-colors cursor-pointer"
              title="Pulisci ricerca (Esc)"
              aria-label="Pulisci ricerca"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd
              className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-500 dark:text-[#6F7B91] bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] rounded-md absolute right-2.5 top-2 pointer-events-none select-none"
              title="Premi Ctrl+K (o ⌘K) per cercare rapidamente nel registro"
            >
              Ctrl+K
            </kbd>
          )}
        </div>

        <div className="flex gap-2 shrink-0 flex-wrap items-center">
          {availableClasses.length > 0 && (
            <select
              aria-label="Filtra le consegne per classe o sezione"
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/30 text-blue-800 dark:text-blue-200 outline-none focus:border-blue-400 cursor-pointer"
              title="Filtra le consegne per classe o sezione"
            >
              <option value="All">Tutte le classi ({totalSubmissionsCount})</option>
              {availableClasses.map((clsName) => (
                <option key={clsName} value={clsName}>
                  {clsName}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              setChronologicalSortBy("recent");
              setStudentSortBy("recent");
              setExamRosterSort("recent");
              setExamSortBy("recent");
              setClassRosterSort("recent");
            }}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              (submissionViewMode === "chronological" && chronologicalSortBy === "recent") ||
              (submissionViewMode === "by_student" && studentSortBy === "recent") ||
              (submissionViewMode === "by_exam" && examRosterSort === "recent") ||
              (submissionViewMode === "by_class" && classRosterSort === "recent")
                ? "bg-slate-200/80 dark:bg-[#242D3B] border-blue-500/35 text-slate-900 dark:text-[#F3F5F8]"
                : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
            title="Ordina l'elenco per data e ora di consegna più recente"
          >
            <Clock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>Più recenti</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setChronologicalSortBy("grade_desc");
              setStudentSortBy("highest_avg");
              setExamRosterSort("grade_desc");
              setExamSortBy("highest_avg");
              setClassRosterSort("grade_desc");
              setClassSortBy("highest_avg");
            }}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              (submissionViewMode === "chronological" && chronologicalSortBy === "grade_desc") ||
              (submissionViewMode === "by_student" && studentSortBy === "highest_avg") ||
              (submissionViewMode === "by_exam" && examRosterSort === "grade_desc") ||
              (submissionViewMode === "by_class" && classRosterSort === "grade_desc")
                ? "bg-slate-200/80 dark:bg-[#242D3B] border-blue-500/35 text-slate-900 dark:text-[#F3F5F8]"
                : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
            title="Ordina l'elenco studenti per voto IA decrescente (10 → 1)"
          >
            <Award className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
            <span>Voto decrescente</span>
          </button>
          <button
            type="button"
            onClick={() => setBlindGradingMode(!blindGradingMode)}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              blindGradingMode
                ? "bg-amber-500/15 border-amber-400/40 text-amber-800 dark:text-amber-200"
                : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
            title="Attiva la correzione in cieco anonimizzando i nomi degli studenti"
          >
            {blindGradingMode ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />}
            <span>{blindGradingMode ? "Cieco attivo" : "Correzione in cieco"}</span>
          </button>

          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08]">
            {(["All", "Quiz", "Workbook"] as const).map((typeOption) => (
              <button
                key={typeOption}
                type="button"
                onClick={() => setFilterType(typeOption)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                  filterType === typeOption
                    ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8]"
                    : "text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                }`}
              >
                {typeOption === "All" ? "Tutti" : typeOption}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick-filter status controls */}
      {totalSubmissionsCount > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-slate-600 dark:text-[#8E9AAE] mr-1">
            Stato:
          </span>
          <button
            type="button"
            onClick={() => setFilterStatus("all")}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              filterStatus === "all"
                ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-slate-300 dark:border-white/20"
                : "bg-white dark:bg-[#131820] text-slate-600 dark:text-[#8E9AAE] border-[#DCE2EC] dark:border-white/[0.08] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
            }`}
          >
            Tutte ({statusCounts.total})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus((prev) => (prev === "unvalidated" ? "all" : "unvalidated"))}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              filterStatus === "unvalidated"
                ? "bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-400/50"
                : "bg-white dark:bg-[#131820] text-slate-600 dark:text-[#8E9AAE] border-[#DCE2EC] dark:border-white/[0.08] hover:text-sky-800 dark:hover:text-sky-200"
            }`}
          >
            Da convalidare ({statusCounts.unvalidated})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus((prev) => (prev === "pending_nv" ? "all" : "pending_nv"))}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              filterStatus === "pending_nv"
                ? "bg-rose-500/20 text-rose-800 dark:text-rose-200 border-rose-400/50"
                : statusCounts.pendingNv > 0
                ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25 hover:bg-rose-500/15"
                : "bg-white dark:bg-[#131820] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06] hover:text-slate-700 dark:hover:text-[#A3AFBF]"
            }`}
          >
            Sospese N.V. ({statusCounts.pendingNv})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus((prev) => (prev === "violations" ? "all" : "violations"))}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              filterStatus === "violations"
                ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-400/50"
                : statusCounts.violations > 0
                ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25 hover:bg-amber-500/15"
                : "bg-white dark:bg-[#131820] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06] hover:text-slate-700 dark:hover:text-[#A3AFBF]"
            }`}
          >
            Con segnalazioni ({statusCounts.violations})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus((prev) => (prev === "attention" ? "all" : "attention"))}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              filterStatus === "attention"
                ? "bg-orange-500/20 text-orange-800 dark:text-orange-200 border-orange-400/50"
                : statusCounts.attention > 0
                ? "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25 hover:bg-orange-500/15"
                : "bg-white dark:bg-[#131820] text-slate-500 dark:text-[#5F6C82] border-slate-200/80 dark:border-white/[0.06] hover:text-slate-700 dark:hover:text-[#A3AFBF]"
            }`}
          >
            Da attenzionare &lt;6 ({statusCounts.attention})
          </button>
          {filterStatus !== "all" && (
            <button
              type="button"
              onClick={() => setFilterStatus("all")}
              className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
            >
              Ripristina
            </button>
          )}
        </div>
      )}

      {(Boolean(searchQuery.trim()) ||
        filterClass !== "All" ||
        filterType !== "All" ||
        filterStatus !== "all") && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-blue-500/[0.06] dark:bg-blue-500/[0.09] border border-blue-500/20 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-700 dark:text-slate-200">
            <span className="font-semibold text-blue-700 dark:text-blue-300">Filtri attivi</span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span className="font-mono tabular-nums">
              Visualizzati <strong>{filteredSubmissionsCount}</strong> di <strong>{totalSubmissionsCount}</strong> elaborati
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setFilterClass("All");
              setFilterType("All");
              setFilterStatus("all");
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Azzera tutti i filtri</span>
          </button>
        </div>
      )}

      {deleteNotify && (
        <div
          role={deleteNotify.type === "error" ? "alert" : "status"}
          aria-live={deleteNotify.type === "error" ? "assertive" : "polite"}
          className={`p-3.5 rounded-xl mb-4 text-xs font-semibold border ${
            deleteNotify.type === "success"
              ? "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25"
              : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25"
          } animate-fadeIn`}
        >
          {deleteNotify.message}
        </div>
      )}
    </>
  );
});
TeacherSubmissionsFilterBar.displayName = "TeacherSubmissionsFilterBar";
