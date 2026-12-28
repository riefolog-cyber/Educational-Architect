import React from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { formatSubmissionEmailOrCode } from "../utils/zeroPiiRoster";
import { normalizeClassLabel } from "../utils/classGrouping";

export interface LiveStudentRowData {
  id: string;
  studentName: string;
  studentEmail: string;
  studentClass?: string;
  answeredCount: number;
  totalQuestions: number;
  mcDoneCount?: number;
  openDoneCount?: number;
  currentProgressPercent: number;
  tabSwitches: number;
  pasteAttempts: number;
  splitScreenAttempts?: number;
  lastHeartbeat: string;
  lastHeartbeatServerMs?: number;
  status: "waiting" | "in_progress" | "self_evaluating" | "submitted" | "offline";
  joinedAt?: string;
  sessionRunId?: string;
  locked?: boolean;
  lockReason?: string;
  lockedAt?: string;
  lockId?: string;
  unlockedAt?: string;
  teacherNotice?: string;
  teacherNoticeAt?: string;
  teacherNoticeAckAt?: string;
  classNoticeAckAt?: string;
  assignedFila?: "A" | "B";
  besExpiryIso?: string;
  extendedExpiryIso?: string;
}

export interface LiveStudentRowCardProps {
  student: LiveStudentRowData;
  displayName: string;
  blindLimMode: boolean;
  isStuck: boolean;
  relativeHeartbeat: string;
  lockedDurationText: string | null;
  extraTimeBadge: { label: string; title: string } | null;
  teacherNoticeAcked: boolean;
  classNoticeAcked: boolean;
  anyUnlocking: boolean;
  isUnlocking: boolean;
  isUnlockSuccess: boolean;
  anyExtending: boolean;
  extendedOkMinutes: number | null;
  isNoticeOpen: boolean;
  isNoticeSent: boolean;
  isClearingNotice: boolean;
  isRemoving: boolean;
  noticeText: string;
  sendingNotice: boolean;
  individualNoticePresets: readonly string[];
  forceUnlockLabel: string;
  onNoticeTextChange: (text: string) => void;
  onRemoteUnlock: (studentId: string) => void;
  onExtendStudentTime: (student: LiveStudentRowData, minutes: number) => void;
  onToggleNotice: (student: LiveStudentRowData) => void;
  onCloseNotice: () => void;
  onSendNotice: (studentId: string) => void;
  onClearNotice: (studentId: string) => void;
  onRemoveStudent: (studentId: string) => void;
}

const LiveStudentRowCard: React.FC<LiveStudentRowCardProps> = React.memo(
  ({
    student,
    displayName,
    blindLimMode,
    isStuck,
    relativeHeartbeat,
    lockedDurationText,
    extraTimeBadge,
    teacherNoticeAcked,
    classNoticeAcked,
    anyUnlocking,
    isUnlocking,
    isUnlockSuccess,
    anyExtending,
    extendedOkMinutes,
    isNoticeOpen,
    isNoticeSent,
    isClearingNotice,
    isRemoving,
    noticeText,
    sendingNotice,
    individualNoticePresets,
    forceUnlockLabel,
    onNoticeTextChange,
    onRemoteUnlock,
    onExtendStudentTime,
    onToggleNotice,
    onCloseNotice,
    onSendNotice,
    onClearNotice,
    onRemoveStudent,
  }) => {
    const isOffline = student.status === "offline";
    const splitAttempts = student.splitScreenAttempts || 0;
    const hasAlerts = !isOffline && (student.tabSwitches > 0 || student.pasteAttempts > 0 || splitAttempts > 0);
    const percent = Math.min(100, Math.max(0, student.currentProgressPercent || 0));
    const hasBreakdown = typeof student.mcDoneCount === "number" || typeof student.openDoneCount === "number";

    return (
      <div
        className={`p-4 transition-all flex flex-col gap-3 rounded-2xl mx-2 my-2 border ${
          student.locked
            ? "bg-red-50 dark:bg-red-950/50 border-red-500/70 ring-2 ring-red-500/40 shadow-lg shadow-red-950/50 hover:bg-red-100/80 dark:hover:bg-red-950/60"
            : student.status === "submitted"
            ? "bg-blue-50/80 dark:bg-blue-950/25 border-blue-500/40 shadow-sm shadow-blue-950/30 hover:bg-blue-100/80 dark:hover:bg-blue-950/35 hover:border-blue-500/60"
            : hasAlerts
            ? "bg-red-500/5 border-red-500/20 hover:bg-red-500/10"
            : isStuck
            ? "bg-amber-50/80 dark:bg-amber-950/25 border-amber-500/35 hover:bg-amber-100/80 dark:hover:bg-amber-950/35"
            : "bg-white/80 dark:bg-[#131820]/40 border-slate-200/80 dark:border-white/5 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04] hover:border-slate-300 dark:hover:border-white/15"
        } ${isOffline && !student.locked ? "opacity-55" : ""}`}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 w-full">
          {/* Student identity */}
          <div className="min-w-[220px] max-w-md">
            <div className="flex items-center gap-3">
              <div
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  student.status === "submitted"
                    ? "bg-blue-400"
                    : student.locked
                    ? "bg-rose-500"
                    : isOffline
                    ? "bg-slate-600"
                    : isStuck
                    ? "bg-amber-400"
                    : "bg-blue-400/80"
                }`}
                title={
                  student.locked
                    ? "Prova bloccata"
                    : student.status === "submitted"
                    ? "Prova consegnata con successo"
                    : isOffline
                    ? "Segnale perso: alunno non connesso"
                    : isStuck
                    ? "Nessun avanzamento negli ultimi 3 minuti"
                    : "Connesso e attivo"
                }
              />
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                  <span className={blindLimMode ? "font-mono text-amber-700 dark:text-amber-300" : ""}>
                    {displayName}
                  </span>
                  {student.studentClass && (
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-500/30">
                      {student.studentClass}
                    </span>
                  )}
                  {student.assignedFila && (
                    <span
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                        student.assignedFila === "B"
                          ? "bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border-[#818CF8]/35"
                          : "bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-500/35"
                      }`}
                    >
                      Fila {student.assignedFila}
                    </span>
                  )}
                  {extraTimeBadge && (
                    <span
                      className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-800 dark:text-sky-200 border border-sky-400/35"
                      title={extraTimeBadge.title}
                    >
                      {extraTimeBadge.label}
                    </span>
                  )}
                  {student.status === "submitted" && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-500/40 flex items-center gap-1 shadow-xs">
                      <CheckCircle2 className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                      Consegnato ✓
                    </span>
                  )}
                  {student.status === "self_evaluating" && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      Autovalutazione
                    </span>
                  )}
                  {student.status === "waiting" && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                      In attesa di inizio
                    </span>
                  )}
                  {isStuck && (
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40"
                      title="Lo studente è fermo sullo stesso numero di risposte da oltre 3 minuti"
                    >
                      Fermo &gt;3m
                    </span>
                  )}
                  {student.locked && (
                    <span
                      className="text-[10px] font-bold px-2.5 py-0.5 rounded-lg bg-red-500/20 text-red-800 dark:text-red-100 border border-red-500/50 flex items-center gap-1"
                      title={
                        blindLimMode
                          ? "Prova bloccata"
                          : student.lockReason || "Prova bloccata: lo studente ha lasciato la pagina"
                      }
                    >
                      <Lock className="w-3 h-3 text-red-700 dark:text-red-300" />
                      PROVA BLOCCATA
                    </span>
                  )}
                  {isOffline && (
                    <span className="text-[10px] font-normal px-2 py-0.5 rounded-lg bg-slate-500/20 text-slate-700 dark:text-slate-300 border border-slate-500/30">
                      {student.locked ? "Riconnessione..." : "Non connesso"}
                    </span>
                  )}
                </h4>
                <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono mt-0.5">
                  {blindLimMode
                    ? "Identità nascosta (Modalità LIM)"
                    : formatSubmissionEmailOrCode(student, { prefix: "Pseudonimizzazione · " })}
                </p>
                {student.teacherNotice && (
                  <p
                    className="text-[10px] text-[#4338CA] dark:text-[#A5B4FC] mt-1 flex items-center gap-1.5 truncate max-w-xs"
                    title={blindLimMode ? "Avviso personale inviato" : student.teacherNotice}
                  >
                    <MessageSquare className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {blindLimMode
                        ? "Avviso docente attivo (LIM Cieca)"
                        : `Avviso inviato: “${student.teacherNotice}”`}
                    </span>
                    {teacherNoticeAcked && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-500/35 text-blue-700 dark:text-blue-300 font-mono text-[9px] font-bold shrink-0">
                        ✓ Letto
                      </span>
                    )}
                  </p>
                )}
                {classNoticeAcked && (
                  <p className="text-[10px] text-blue-700 dark:text-blue-300 mt-0.5 flex items-center gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-500/35 text-blue-800 dark:text-blue-200 font-mono text-[9px] font-bold">
                      ✓ Letto avviso classe
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* Prominent lock details banner if student is locked */}
            {student.locked && (
              <div className="mt-2.5 p-2 rounded-xl bg-red-50 dark:bg-red-950/80 border border-red-500/40 text-[11px] text-red-900 dark:text-red-100 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-red-700 dark:text-red-300">Motivo del blocco: </span>
                  <span className="text-red-900 dark:text-red-100">
                    {blindLimMode
                      ? "Dettaglio nascosto (Modalità LIM Cieca attiva)"
                      : student.lockReason || "Perdita di focus dalla finestra o uscita schermo intero"}
                  </span>
                  {lockedDurationText && (
                    <span className="text-[10px] text-red-700/90 dark:text-red-300/80 font-mono ml-2">
                      (bloccato da {lockedDurationText})
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Progress bar */}
          <div className="w-full sm:w-56 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
              <span className="font-medium">Avanzamento:</span>
              <span className="font-mono text-slate-900 dark:text-white font-bold">
                {Math.min(student.answeredCount, student.totalQuestions)}/{student.totalQuestions} ({percent}%)
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 dark:bg-[#0C0F14] rounded-full overflow-hidden border border-[#DCE2EC] dark:border-white/[0.08]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  student.status === "submitted"
                    ? "bg-blue-400"
                    : percent > 75
                    ? "bg-blue-400/90"
                    : percent > 40
                    ? "bg-blue-500/80"
                    : "bg-[#818CF8]"
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>
            {hasBreakdown && (
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 dark:text-slate-400">
                <span>
                  Chiuse: <b className="text-slate-800 dark:text-slate-200">{student.mcDoneCount ?? 0}</b>
                </span>
                <span>
                  Aperte: <b className="text-slate-800 dark:text-slate-200">{student.openDoneCount ?? 0}</b>
                </span>
              </div>
            )}
          </div>

          {/* Anti-cheat report & Actions */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-between sm:justify-end w-full sm:w-auto">
            {student.locked && (
              <button
                type="button"
                onClick={() => onRemoteUnlock(student.id)}
                disabled={anyUnlocking}
                className="px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-500/25 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 shrink-0"
                title={`Sblocca la prova di ${displayName} con 1 click`}
              >
                {isUnlockSuccess ? (
                  <>
                    <Check className="w-4 h-4 text-blue-950" />
                    <span>Sbloccato ✓</span>
                  </>
                ) : isUnlocking ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Sblocco...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Sblocca Alunno</span>
                  </>
                )}
              </button>
            )}
            {student.status === "submitted" ? (
              <div className="px-2.5 py-1 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold flex items-center gap-1.5 shadow-xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Consegna Registrata</span>
              </div>
            ) : hasAlerts ? (
              blindLimMode ? (
                <div className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
                  <span>Nota monitor (LIM Cieca)</span>
                </div>
              ) : (
                <div className="px-2.5 py-1 rounded-xl bg-red-500/15 border border-red-500/30 text-red-700 dark:text-red-300 text-[11px] font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" />
                  <span>
                    {[
                      student.tabSwitches > 0 ? `${student.tabSwitches} uscite` : "",
                      student.pasteAttempts > 0 ? `${student.pasteAttempts} incolla bloccati` : "",
                      splitAttempts > 0 ? `${splitAttempts} split/schermo intero` : "",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </div>
              )
            ) : isOffline ? (
              <div className="px-2.5 py-1 rounded-xl bg-slate-500/10 border border-slate-500/20 text-slate-600 dark:text-slate-400 text-[10px] font-medium flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>Segnale perso</span>
              </div>
            ) : (
              <div className="px-2.5 py-1 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-300 text-[10px] font-medium flex items-center gap-1.5">
                <Activity className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                <span>In prova regolare</span>
              </div>
            )}

            {student.status !== "submitted" && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onExtendStudentTime(student, 5)}
                  disabled={anyExtending}
                  title={`Concedi +5 minuti extra individuali a ${displayName}`}
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-colors border disabled:opacity-50 ${
                    extendedOkMinutes === 5
                      ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30"
                      : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-blue-500/20 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                  }`}
                >
                  {extendedOkMinutes === 5 ? "+5m ✓" : "+5m"}
                </button>
                <button
                  type="button"
                  onClick={() => onExtendStudentTime(student, 10)}
                  disabled={anyExtending}
                  title={`Concedi +10 minuti extra individuali a ${displayName}`}
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-colors border disabled:opacity-50 ${
                    extendedOkMinutes === 10
                      ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30"
                      : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-blue-500/20 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                  }`}
                >
                  {extendedOkMinutes === 10 ? "+10m ✓" : "+10m"}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleNotice(student)}
                  title={`Invia un messaggio mirato a ${displayName}`}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                    isNoticeSent
                      ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                      : isNoticeOpen
                      ? "bg-[#818CF8]/20 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/45"
                      : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-[#818CF8]/15 text-slate-700 dark:text-slate-300 hover:text-[#4338CA] dark:hover:text-[#A5B4FC] border border-[#DCE2EC] dark:border-white/10"
                  }`}
                >
                  {isNoticeSent ? <Check className="w-3 h-3" /> : <MessageSquare className="w-3 h-3" />}
                  <span>{isNoticeSent ? "Inviato" : "Avviso"}</span>
                </button>
                {!student.locked && (
                  <button
                    type="button"
                    onClick={() => onRemoteUnlock(student.id)}
                    disabled={anyUnlocking}
                    title={`Re-invia segnale di sblocco a ${displayName} se il dispositivo risulta ancora bloccato`}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shrink-0 disabled:opacity-50 ${
                      isUnlockSuccess
                        ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/35"
                        : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-blue-500/15 text-slate-600 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 border border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/35"
                    }`}
                  >
                    {isUnlockSuccess ? (
                      <Check className="w-3 h-3" />
                    ) : isUnlocking ? (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    ) : (
                      <Unlock className="w-3 h-3" />
                    )}
                    <span>{isUnlockSuccess ? "Re-inviato" : forceUnlockLabel}</span>
                  </button>
                )}
              </div>
            )}

            {/* Relative heartbeat */}
            <span className="text-[10px] text-slate-500 font-mono w-16 text-right shrink-0">
              {relativeHeartbeat}
            </span>

            {/* Remove single student button */}
            {(isOffline || student.status === "submitted") && (
              <button
                type="button"
                onClick={() => onRemoveStudent(student.id)}
                disabled={isRemoving}
                aria-label={`Rimuovi ${displayName} dal monitor d'aula`}
                title={`Rimuovi ${displayName} da questo monitor d'aula`}
                className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {isNoticeOpen && (
          <div className="space-y-2 pt-2 border-t border-[#DCE2EC] dark:border-white/10">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[9px] font-mono uppercase font-bold text-slate-600 dark:text-[#8E9AAE]">
                Rapidi:
              </span>
              {individualNoticePresets.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onNoticeTextChange(p)}
                  className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-100 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-[10px] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSendNotice(student.id);
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <input
                type="text"
                aria-label="Messaggio di avviso rapido per lo studente"
                value={noticeText}
                onChange={(e) => onNoticeTextChange(e.target.value)}
                placeholder={`Scrivi un avviso rapido a ${displayName} (es. 'Mancano 5 minuti, procedi alla consegna')...`}
                maxLength={280}
                autoFocus
                className="flex-1 px-3 py-1.5 text-xs bg-slate-100 dark:bg-[#0C0F14] border border-[#818CF8]/40 focus:border-[#818CF8] rounded-lg text-slate-900 dark:text-white outline-none"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="submit"
                  disabled={sendingNotice || !noticeText.trim()}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3 h-3" />
                  <span>{sendingNotice ? "Invio..." : "Invia"}</span>
                </button>
                {student.teacherNotice && (
                  <button
                    type="button"
                    onClick={() => onClearNotice(student.id)}
                    disabled={isClearingNotice || sendingNotice}
                    title="Rimuovi l'avviso dallo schermo dello studente"
                    className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-700 dark:text-red-300 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {isClearingNotice ? "..." : "Rimuovi"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCloseNotice}
                  aria-label="Chiudi pannello avviso rapido"
                  title="Chiudi avviso rapido"
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.04] dark:hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }
);

LiveStudentRowCard.displayName = "LiveStudentRowCard";

export default LiveStudentRowCard;
export { normalizeClassLabel };
