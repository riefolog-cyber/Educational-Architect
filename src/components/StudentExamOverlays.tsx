import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Maximize2,
  X,
} from "lucide-react";
import {
  detectSplitScreenStatus,
  formatItalianDateTime,
  isAppFullScreen,
  isAppleMobile,
  requestAppFullScreen,
  type SplitScreenDetection,
} from "../utils";
import type { MissingQuestionItem } from "./StudentView";

export interface StudentNoticeHistoryItem {
  id: string;
  kind: "teacher" | "class";
  text: string;
  at: string;
  targetClass?: string;
}

export interface StudentExamOverlaysProps {
  isFullscreenBlocked: boolean;
  isExamActive: boolean;
  avvisoMaxSec: number;
  onRestoreFullscreen: () => void;
  isSplitScreenBlocked: boolean;
  onSplitScreenRecheck: (next: SplitScreenDetection) => void;
  infractionModalMsg: string | null;
  onDismissInfractionModal: () => void;
  showMissingQuestionsModal: boolean;
  missingQuestionsList: MissingQuestionItem[];
  onCloseMissingModal: () => void;
  onJumpToMissingQuestion: (anchorId: string) => void;
  showNoticeHistory: boolean;
  noticeHistory: StudentNoticeHistoryItem[];
  onCloseNoticeHistory: () => void;
}

export const StudentExamOverlays: React.FC<StudentExamOverlaysProps> = ({
  isFullscreenBlocked,
  isExamActive,
  avvisoMaxSec,
  onRestoreFullscreen,
  isSplitScreenBlocked,
  onSplitScreenRecheck,
  infractionModalMsg,
  onDismissInfractionModal,
  showMissingQuestionsModal,
  missingQuestionsList,
  onCloseMissingModal,
  onJumpToMissingQuestion,
  showNoticeHistory,
  noticeHistory,
  onCloseNoticeHistory,
}) => {
  return (
    <>
      {/* Dedicated Desktop Fullscreen Enforcement Modal */}
      {isFullscreenBlocked && isExamActive && !isAppleMobile() && (
        <div className="fixed inset-0 bg-slate-900/75 dark:bg-[#080A0E]/95 z-[99998] flex flex-col justify-center items-center p-6 text-center leading-relaxed backdrop-blur-sm animate-fadeIn">
          <div className="p-4 bg-amber-500/12 border border-amber-500/35 text-amber-700 dark:text-amber-400 rounded-2xl mb-5">
            <Maximize2 className="w-10 h-10" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mb-2 uppercase tracking-wide">
            Schermo Intero Obbligatorio
          </h2>
          <p className="text-sm text-amber-800 dark:text-amber-200/90 max-w-lg mb-4 leading-relaxed">
            Sui computer fissi e postazioni PC scolastiche la prova deve svolgersi esclusivamente a <b>Schermo Intero</b> per garantire la regolarità del test ed impedire l&apos;accesso ad altre finestre o applicazioni.
            <br />
            <span className="text-rose-700 dark:text-rose-300 font-semibold mt-1.5 inline-block">
              Attenzione: hai {avvisoMaxSec} secondi per rientrare a schermo intero. Oltre i {avvisoMaxSec} secondi la prova si bloccherà e richiederà lo sblocco del docente.
            </span>
          </p>
          <div className="p-3 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl text-xs text-slate-700 dark:text-[#C6D0DF] font-mono mb-6 max-w-md">
            Clicca sul pulsante qui sotto per riattivare immediatamente la modalità a Schermo Intero e continuare il test.
          </div>
          <button
            type="button"
            onClick={async () => {
              await requestAppFullScreen();
              if (isAppFullScreen()) {
                onRestoreFullscreen();
              }
            }}
            className="px-6 py-3.5 bg-amber-500 hover:bg-amber-400 text-[#0C0F14] font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer text-sm"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Ripristina Schermo Intero e Continua</span>
          </button>
        </div>
      )}

      {/* Active Exam Split-Screen Blocking Overlay */}
      {isSplitScreenBlocked && isExamActive && (
        <div className="fixed inset-0 bg-slate-900/75 dark:bg-[#080A0E]/95 z-[99999] flex flex-col justify-center items-center p-6 text-center leading-relaxed backdrop-blur-sm">
          <div className="p-4 bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-400 rounded-2xl mb-6">
            <AlertTriangle className="w-10 h-10" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mb-2 uppercase tracking-wide">
            SCHERMO CONDIVISO RILEVATO
          </h2>
          <p className="text-sm text-rose-800 dark:text-rose-200 max-w-lg mb-4 leading-relaxed">
            È stata rilevata la modalità split-screen o un&apos;altra applicazione (es. WhatsApp, chat, browser) affiancata al test d&apos;esame.
            La prova è stata <b>temporaneamente sospesa</b> e la violazione è stata annotata nel registro ufficiale del docente.
          </p>
          <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-500/30 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-mono mb-6 max-w-md">
            Chiudi l&apos;altra applicazione oppure trascina il separatore per espandere il test a tutto schermo.
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!isAppleMobile()) await requestAppFullScreen();
              const next = detectSplitScreenStatus();
              onSplitScreenRecheck(next);
            }}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>{isAppleMobile() ? "Ho sistemato: ricontrolla" : "Espandi a Tutto Schermo"}</span>
          </button>
        </div>
      )}

      {/* Screen infraction alerts overlay */}
      {infractionModalMsg && (
        <div className="fixed inset-0 bg-rose-50 dark:bg-[#1A080C]/95 z-[9999] flex flex-col justify-center items-center p-6 text-center leading-relaxed">
          <div className="p-4 bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-400 rounded-2xl mb-6">
            <AlertTriangle className="w-10 h-10" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mb-2 uppercase tracking-wide">
            NOTIFICA DI VIOLAZIONE
          </h2>
          <p className="text-base text-rose-800 dark:text-rose-200 max-w-md mb-8">
            {infractionModalMsg}
          </p>
          <button
            type="button"
            onClick={onDismissInfractionModal}
            className="px-8 py-3 bg-[#F3F5F8] text-[#0C0F14] font-bold hover:bg-white rounded-xl max-w-xs transition-colors cursor-pointer"
          >
            Ho Capito, riprendo il test
          </button>
        </div>
      )}

      {/* Didactic guidance for incomplete questions */}
      {showMissingQuestionsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quesiti ancora senza risposta"
          onClick={onCloseMissingModal}
          className="fixed inset-0 bg-slate-900/50 dark:bg-[#080A0E]/85 z-[9999] flex flex-col justify-center items-center p-4 sm:p-6 backdrop-blur-sm animate-fadeIn text-left"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#131820] border border-amber-500/35 rounded-2xl p-6 sm:p-8 max-w-xl w-full shadow-[0_24px_80px_rgba(0,0,0,0.65)] flex flex-col max-h-[90vh]"
          >
            <div className="flex items-start gap-4 mb-4 pb-4 border-b border-[#DCE2EC] dark:border-white/10">
              <div className="p-3 bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 rounded-2xl shrink-0">
                <AlertCircle className="w-7 h-7" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white">
                  Completa tutti i quesiti prima di consegnare
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                  Per procedere con la consegna ufficiale e ricevere la correzione, devi fornire una risposta a ogni domanda della prova.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between mb-3 text-xs">
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                Quesiti ancora senza risposta ({missingQuestionsList.length}):
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-400 hidden sm:inline">
                Clicca su &quot;Vai al quesito&quot; per rispondere subito
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1.5 mb-6 max-h-[380px] scrollbar-thin">
              {missingQuestionsList.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-3.5 bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 hover:border-amber-500/40 rounded-2xl flex items-center justify-between gap-3 transition-colors group"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-white font-mono">
                        {item.label}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-medium">
                        {item.domandaTipoLabel}
                      </span>
                      {item.sectionTitle && (
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">
                          ({item.sectionTitle})
                        </span>
                      )}
                    </div>
                    {item.domandaText && (
                      <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                        {item.domandaText}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpToMissingQuestion(item.anchorId)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 text-xs font-bold transition-all border border-amber-500/30 hover:border-amber-500 shrink-0 flex items-center gap-1 cursor-pointer active:scale-95"
                  >
                    <span>Vai al quesito</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-[#DCE2EC] dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-[11px] text-slate-600 dark:text-slate-400 text-center sm:text-left">
                💡 Tutte le tue risposte digitate finora sono già salvate automaticamente.
              </span>
              <button
                type="button"
                onClick={onCloseMissingModal}
                className="w-full sm:w-auto px-6 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-xl transition-all shadow-lg cursor-pointer active:scale-95 text-center shrink-0"
              >
                Torna alla prova e completa i quesiti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Notice History Modal / Drawer during Exam */}
      {showNoticeHistory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Centro avvisi del docente"
          onClick={onCloseNoticeHistory}
          className="fixed inset-0 z-[100012] bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.65)] text-left"
          >
            <div className="flex items-center justify-between border-b border-[#DCE2EC] dark:border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#4338CA] dark:text-[#818CF8]" />
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F3F5F8] uppercase tracking-wider">
                  Centro Avvisi del Docente ({noticeHistory.length})
                </h3>
              </div>
              <button
                type="button"
                aria-label="Chiudi centro avvisi"
                onClick={onCloseNoticeHistory}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {noticeHistory.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-2xl border text-xs space-y-1 ${
                    item.kind === "teacher"
                      ? "bg-white dark:bg-[#131820] border-[#818CF8]/35 text-[#4338CA] dark:text-[#C7D2FE]"
                      : "bg-blue-50/90 dark:bg-blue-950/35 border-blue-500/30 text-blue-900 dark:text-blue-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
                    <span
                      className={
                        item.kind === "teacher"
                          ? "text-[#4338CA] dark:text-[#818CF8]"
                          : "text-blue-700 dark:text-blue-300"
                      }
                    >
                      {item.kind === "teacher"
                        ? "📩 Avviso Personale"
                        : item.targetClass
                        ? `📢 Classe ${item.targetClass}`
                        : "📢 Avviso alla Classe"}
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-400">
                      {formatItalianDateTime(item.at, "time", "")}
                    </span>
                  </div>
                  <p className="text-sm text-slate-900 dark:text-white leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onCloseNoticeHistory}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-bold cursor-pointer"
              >
                Torna alla Prova
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default StudentExamOverlays;
