import React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  ChevronRight,
  GraduationCap,
  Info,
  Maximize2,
} from "lucide-react";
import {
  detectSplitScreenStatus,
  isAppleMobile,
  requestAppFullScreen,
  type SplitScreenDetection,
} from "../utils";
import { normalizeClassLabel } from "../utils/classGrouping";
import { saveScopedStudentClass } from "../utils/clientStorage";

export interface StudentPreExamSetupProps {
  sessionPin: string;
  splitScreenInfo: SplitScreenDetection;
  onSplitScreenInfoChange: (next: SplitScreenDetection) => void;
  sessionTargetClass: string;
  sessionAllowedClasses: string[];
  sessionRestrictClasses: boolean;
  studentClassInput: string;
  onStudentClassInputChange: (next: string) => void;
  userEmail?: string;
  sharedPcActive: boolean;
  onBack: () => void;
  onStartExam: () => void;
}

export const StudentPreExamSetup: React.FC<StudentPreExamSetupProps> = ({
  sessionPin,
  splitScreenInfo,
  onSplitScreenInfoChange,
  sessionTargetClass,
  sessionAllowedClasses,
  sessionRestrictClasses,
  studentClassInput,
  onStudentClassInputChange,
  userEmail,
  sharedPcActive,
  onBack,
  onStartExam,
}) => {
  const normalizedStudentClass = normalizeClassLabel(studentClassInput);
  const isClassBlocked = Boolean(
    sessionRestrictClasses &&
      sessionAllowedClasses.length > 0 &&
      normalizedStudentClass &&
      !sessionAllowedClasses.includes(normalizedStudentClass)
  );
  const isClassMismatch = Boolean(
    !sessionRestrictClasses &&
      sessionTargetClass &&
      normalizedStudentClass &&
      normalizedStudentClass !== sessionTargetClass
  );

  return (
    <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-6 sm:p-10 rounded-2xl">
      <div className="flex justify-between items-center mb-6 pb-4 border-b border-[#DCE2EC] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Indietro
        </button>
        <span className="text-xs bg-slate-100 dark:bg-[#0C0F14] text-[#4338CA] dark:text-[#818CF8] font-mono font-bold px-3 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/[0.08] tabular-nums">
          PIN: {sessionPin}
        </span>
      </div>

      <div className="flex items-center gap-3.5 mb-6">
        <div className="p-2.5 bg-amber-500/12 border border-amber-500/25 rounded-xl text-amber-700 dark:text-amber-400">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight">
            Modalità Integrità Esame Attiva
          </h3>
          <p className="text-sm text-slate-600 dark:text-[#8E9AAE]">
            Educational Architect rileva violazioni di condotta in tempo reale.
          </p>
        </div>
      </div>

      <div className="space-y-4 bg-slate-100 dark:bg-[#0C0F14] p-6 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] text-sm leading-relaxed mb-6">
        <p className="font-semibold text-yellow-500 flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0" />
          Comportamenti monitorati e registrati nel log d&apos;esame del docente:
        </p>
        <ul className="space-y-2.5 text-slate-700 dark:text-slate-300 pl-2">
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-red-400 rounded-full shrink-0" />
            <span>
              <b>Schermo Diviso / Multi-Finestra vietato</b>: È rigorosamente proibito affiancare altre applicazioni (es. WhatsApp, chat, browser). Il test richiede schermo intero a 100%.
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-red-400 rounded-full shrink-0" />
            <span>
              <b>Uscita da schermo intero / Cambio Tab / Perdita Focus</b>: Solo un allontanamento di oltre 3 secondi archivia una violazione con durata. Brevi interruzioni di sistema (notifiche, scuotimento accidentale, rotazione schermo) vengono ignorate.
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-red-400 rounded-full shrink-0" />
            <span>
              <b>Copia &amp; Incolla disabilitato</b>: I contenuti scritti devono scaturire dall&apos;elaborazione autonoma dello studente.
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-red-400 rounded-full shrink-0" />
            <span>
              <b>Tasto Destro ed Ispezione bloccati</b>: Funzioni di copia e ispezione codice sorgente disabilitate.
            </span>
          </li>
        </ul>
      </div>

      {/* Real-time Display Integrity / Split-Screen Diagnosis Box */}
      <div className="mb-8">
        {splitScreenInfo.isSplit ? (
          <div role="alert" className="p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-500/50 rounded-2xl text-left space-y-3 shadow-md">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-red-500/20 rounded-xl text-red-700 dark:text-red-400 shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-red-700 dark:text-red-300">
                    ⚠️ Violazione Rilevata: Schermo Diviso / Multi-Finestra Attivo
                  </h4>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-red-500/20 text-red-800 dark:text-red-200 border border-red-500/35 font-bold">
                    Spazio occupato: {Math.round(splitScreenInfo.ratio * 100)}%
                  </span>
                </div>
                <p className="text-xs text-red-800 dark:text-red-200/90 leading-relaxed">
                  {splitScreenInfo.reason ||
                    "L'applicazione è attualmente aperta in modalità ridotta o condivisa con un'altra app (es. WhatsApp, app di messaggistica o browser)."}
                </p>
                <p className="text-[11px] text-red-700 dark:text-red-300 font-semibold pt-1">
                  ⛔ L&apos;avvio della prova è <b>bloccato</b>. Chiudi l&apos;altra applicazione ed espandi il test a schermo intero per sbloccare l&apos;esame.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-red-500/20 flex flex-col sm:flex-row items-center justify-between gap-2">
              <span className="text-[10px] text-red-700 dark:text-red-400/80 font-mono">
                Stato dispositivo: Multi-Window attivo ({splitScreenInfo.mode || "verticale"})
              </span>
              <button
                type="button"
                onClick={async () => {
                  if (!isAppleMobile()) await requestAppFullScreen();
                  const next = detectSplitScreenStatus();
                  onSplitScreenInfoChange(next);
                }}
                className="w-full sm:w-auto px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer active:scale-95"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{isAppleMobile() ? "Ho chiuso l'altra app: ricontrolla" : "Espandi a Schermo Intero"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-3.5 bg-blue-50/90 dark:bg-blue-950/40 border border-blue-500/30 rounded-2xl flex items-center justify-between gap-3 text-blue-700 dark:text-blue-300 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <span className="font-semibold">
                Schermo intero verificato (nessuna applicazione affiancata rilevata)
              </span>
            </div>
            <span className="text-[10px] bg-blue-500/10 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-md font-mono font-bold border border-blue-500/20">
              100% OK ✓
            </span>
          </div>
        )}
      </div>

      {/* Class / Section mandatory confirmation input before starting */}
      <div className="mb-6 p-4 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 text-left">
            <label
              htmlFor="student-class-confirm"
              className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 flex-wrap"
            >
              <GraduationCap className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Classe / Sezione * (Obbligatoria)</span>
              {(sessionTargetClass || sessionAllowedClasses.length > 0) && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                  {sessionRestrictClasses ? "Vincolata: " : "Sessione: "}
                  {sessionAllowedClasses.length > 0 ? sessionAllowedClasses.join(", ") : sessionTargetClass}
                </span>
              )}
            </label>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Dichiarazione obbligatoria: usata dal docente per raggruppare tutte le consegne per classe.
            </p>
            {isClassBlocked && (
                <p id="student-class-confirm-error" role="alert" className="text-[11px] text-red-700 dark:text-red-300 font-semibold pt-0.5">
                  ⛔ Accesso bloccato: il docente ha riservato la prova a {sessionAllowedClasses.join(", ")}.
                </p>
              )}
            {isClassMismatch && (
                <p id="student-class-confirm-warn" role="status" className="text-[11px] text-amber-700 dark:text-amber-300 font-medium pt-0.5">
                  ⚠️ Nota: hai dichiarato {normalizedStudentClass}, mentre il PIN indica {sessionTargetClass}. Verifica che sia corretto.
                </p>
              )}
          </div>
          <input
            id="student-class-confirm"
            type="text"
            required
            maxLength={40}
            aria-invalid={isClassBlocked || undefined}
            aria-describedby={
              isClassBlocked
                ? "student-class-confirm-error"
                : isClassMismatch
                ? "student-class-confirm-warn"
                : undefined
            }
            value={studentClassInput}
            onChange={(e) => {
              const raw = e.target.value.slice(0, 40);
              onStudentClassInputChange(raw);
              const norm = normalizeClassLabel(raw);
              saveScopedStudentClass(userEmail, norm, undefined, undefined, sharedPcActive);
            }}
            onBlur={() => {
              const norm = normalizeClassLabel(studentClassInput);
              if (norm) onStudentClassInputChange(norm);
            }}
            placeholder={
              sessionAllowedClasses[0] || sessionTargetClass
                ? `es. ${sessionAllowedClasses[0] || sessionTargetClass}`
                : "es. 3A, 4B INF"
            }
            className="sm:w-44 p-2.5 bg-white dark:bg-[#131820] border border-slate-300 dark:border-white/15 focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-xs font-bold uppercase tracking-wider outline-none text-center"
          />
        </div>
        {sessionAllowedClasses.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-200/80 dark:border-white/5 text-left">
            <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase font-bold tracking-wider mr-1">
              Selezione rapida:
            </span>
            {sessionAllowedClasses.map((cls) => {
              const isSelected = normalizeClassLabel(studentClassInput) === cls;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => {
                    onStudentClassInputChange(cls);
                    saveScopedStudentClass(userEmail, cls, undefined, undefined, sharedPcActive);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-blue-500/25 text-blue-800 dark:text-blue-200 border-blue-400 shadow-sm"
                      : "bg-white dark:bg-[#131820] text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                  }`}
                >
                  {cls}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onStartExam}
        className={`w-full py-4 font-bold rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-[0.98] ${
          splitScreenInfo.isSplit
            ? "bg-red-600 text-white hover:bg-red-500 border border-red-400/30 shadow-red-500/20"
            : "bg-blue-600 text-white hover:bg-blue-500 shadow-blue-500/15"
        }`}
      >
        {splitScreenInfo.isSplit ? (
          <>
            <AlertTriangle className="w-5 h-5 text-amber-200" />
            <span>⚠️ Schermo Diviso Rilevato — Chiudi l&apos;altra app per Iniziare</span>
          </>
        ) : (
          <>
            <span>Inizia la Prova</span>
            <ChevronRight className="w-5 h-5" />
          </>
        )}
      </button>
    </div>
  );
};

export default StudentPreExamSetup;
