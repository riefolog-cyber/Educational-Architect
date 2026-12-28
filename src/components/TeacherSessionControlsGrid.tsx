import React from "react";
import {
  Clock,
  GraduationCap,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Square,
  Volume2,
} from "lucide-react";
import { TTS_VOICE_OPTIONS, type TtsVoiceName } from "../utils/speechUtils";
import { normalizeClassLabel, parseAllowedClassList } from "../utils/classGrouping";
import { sortZeroPiiRostersByClass, type ZeroPiiClassRoster } from "../utils/zeroPiiRoster";
import { handleSegmentedKeyDown } from "../utils/tablistKeyboard";

export interface TeacherSessionControlsGridProps {
  randomizeQuestions: boolean;
  onChangeRandomizeQuestions: (next: boolean) => void;
  deferSolutions: boolean;
  onChangeDeferSolutions: (next: boolean) => void;
  autoReleaseSolutions: boolean;
  onChangeAutoReleaseSolutions: (next: boolean) => void;
  enforceMinSubmitTime: boolean;
  onChangeEnforceMinSubmitTime: (next: boolean) => void;
  disableAiOpenGrading: boolean;
  onChangeDisableAiOpenGrading: (next: boolean) => void;
  allowRecoveryPlan: boolean;
  onChangeAllowRecoveryPlan: (next: boolean) => void;
  zeroPiiMode: boolean;
  onChangeZeroPiiMode: (next: boolean) => void;
  zeroPiiRosters: ZeroPiiClassRoster[];
  zeroPiiDecodedCount: number;
  targetClass: string;
  onChangeTargetClass: (next: string) => void;
  onOpenZeroPiiModal: (classHint: string) => void;
  besExtraTimePercent: 0 | 25 | 50;
  onChangeBesExtraTimePercent: (next: 0 | 25 | 50) => void;
  besReduceDistractors: boolean;
  onChangeBesReduceDistractors: (next: boolean) => void;
  besAutoOpenBar: boolean;
  onChangeBesAutoOpenBar: (next: boolean) => void;
  allowQuestionReadAloud: boolean;
  onChangeAllowQuestionReadAloud: (next: boolean) => void;
  previewVoiceName: TtsVoiceName;
  onChangePreviewVoiceName: (next: TtsVoiceName) => void;
  previewVoiceState: "idle" | "loading" | "playing";
  onStopVoicePreview: () => void;
  onPreviewReadAloudVoice: (voice: TtsVoiceName) => void;
}

export const TeacherSessionControlsGrid: React.FC<TeacherSessionControlsGridProps> = ({
  randomizeQuestions,
  onChangeRandomizeQuestions,
  deferSolutions,
  onChangeDeferSolutions,
  autoReleaseSolutions,
  onChangeAutoReleaseSolutions,
  enforceMinSubmitTime,
  onChangeEnforceMinSubmitTime,
  disableAiOpenGrading,
  onChangeDisableAiOpenGrading,
  allowRecoveryPlan,
  onChangeAllowRecoveryPlan,
  zeroPiiMode,
  onChangeZeroPiiMode,
  zeroPiiRosters,
  zeroPiiDecodedCount,
  targetClass,
  onChangeTargetClass,
  onOpenZeroPiiModal,
  besExtraTimePercent,
  onChangeBesExtraTimePercent,
  besReduceDistractors,
  onChangeBesReduceDistractors,
  besAutoOpenBar,
  onChangeBesAutoOpenBar,
  allowQuestionReadAloud,
  onChangeAllowQuestionReadAloud,
  previewVoiceName,
  onChangePreviewVoiceName,
  previewVoiceState,
  onStopVoicePreview,
  onPreviewReadAloudVoice,
}) => {
  const sortedLocalRosters = zeroPiiMode
    ? sortZeroPiiRostersByClass(zeroPiiRosters).filter((r) => (r.entries?.length || 0) > 0)
    : [];
  const targetClasses = zeroPiiMode ? parseAllowedClassList(targetClass) : [];
  const rosterByClass = new Map<string, ZeroPiiClassRoster>(
    sortedLocalRosters.map((r) => [normalizeClassLabel(r.className), r])
  );
  const missingClasses = targetClasses.filter((cls) => {
    const found = rosterByClass.get(cls);
    return !found || (found.entries?.length || 0) === 0;
  });
  const readyCount = targetClasses.reduce(
    (acc, cls) => acc + (rosterByClass.get(cls)?.entries?.length || 0),
    0
  );
  const firstMissingClass = missingClasses[0] || "";

  const toggleTargetRosterClass = (cls: string) => {
    const norm = normalizeClassLabel(cls);
    if (!norm) return;
    const current = parseAllowedClassList(targetClass);
    const next = current.includes(norm)
      ? current.filter((c) => c !== norm)
      : [...current, norm];
    onChangeTargetClass(next.join(", "));
  };

  return (
    <>
      {/* Anti-cheat Question & Option Randomization Toggle */}
      <label
        className={`flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
          randomizeQuestions
            ? "border-blue-500/35"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <input
          type="checkbox"
          checked={randomizeQuestions}
          onChange={(e) => onChangeRandomizeQuestions(e.target.checked)}
          className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
        />
        <div className="text-left">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
            <Shuffle className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>Randomizza domande e opzioni</span>
          </span>
          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
            Mescola l&apos;ordine dei quesiti per ogni banco mantenendo intatta la correzione.
          </p>
        </div>
      </label>

      {/* Deferred Solutions Release Toggle */}
      <div
        className={`p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2 text-left transition-colors ${
          deferSolutions
            ? "border-[#818CF8]/45"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={deferSolutions}
            onChange={(e) => {
              const checked = e.target.checked;
              onChangeDeferSolutions(checked);
              if (!checked) {
                onChangeEnforceMinSubmitTime(false);
              }
            }}
            className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
          />
          <div className="text-left">
            <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
              <span>Rilascio differito soluzioni</span>
            </span>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
              Nasconde risposte esatte e spiegazioni finché non le sblocchi dal Monitor d&apos;Aula.
            </p>
          </div>
        </label>
        {deferSolutions && (
          <label className="flex items-start gap-2 pl-6 pt-2 border-t border-slate-200/80 dark:border-white/[0.06] cursor-pointer text-[11px] text-slate-700 dark:text-[#C6D0DF]">
            <input
              type="checkbox"
              checked={autoReleaseSolutions}
              onChange={(e) => onChangeAutoReleaseSolutions(e.target.checked)}
              className="w-3.5 h-3.5 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
            />
            <span>
              Pubblica automaticamente allo scadere del tempo (attende eventuali proroghe BES)
            </span>
          </label>
        )}
      </div>

      {/* Early Submit 70% Minimum Exam-Time Gate Toggle */}
      <label
        className={`md:col-span-2 flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
          enforceMinSubmitTime
            ? "border-[#818CF8]/45"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <input
          type="checkbox"
          checked={enforceMinSubmitTime}
          onChange={(e) => onChangeEnforceMinSubmitTime(e.target.checked)}
          className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
        />
        <div className="text-left">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
            <span>Blocca consegna anticipata (attesa 70% del tempo)</span>
          </span>
          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
            Se attivo, gli studenti possono inviare la prova solo dopo il 70% del tempo previsto. Se disattivo, la consegna è sempre libera fin da subito (modificabile anche dal Monitor d&apos;Aula).
          </p>
        </div>
      </label>

      {/* D.M. 215/2026 & EU AI Act Control: Disable AI grading on open-ended answers */}
      <label
        className={`flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
          disableAiOpenGrading
            ? "border-[#818CF8]/45"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <input
          type="checkbox"
          checked={disableAiOpenGrading}
          onChange={(e) => onChangeDisableAiOpenGrading(e.target.checked)}
          className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
        />
        <div className="text-left">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
            <span>Valutazione senza IA (D.M. 215/2026)</span>
          </span>
          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
            Valuta solo i quesiti oggettivi e lascia le risposte aperte alla correzione manuale del docente.
          </p>
        </div>
      </label>

      {/* Optional AI Recovery Plan Toggle ("Docenza Tutor", default OFF) */}
      <label
        className={`flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
          allowRecoveryPlan
            ? "border-blue-500/35"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <input
          type="checkbox"
          checked={allowRecoveryPlan}
          onChange={(e) => onChangeAllowRecoveryPlan(e.target.checked)}
          className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
        />
        <div className="text-left">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
            <span>Piano di recupero IA (Docenza Tutor)</span>
          </span>
          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
            Consente agli studenti di generare un piano di ripasso personalizzato a fine prova.
          </p>
        </div>
      </label>

      {/* D.M. 215/2026 Point 1: Optional per-class Zero-PII Two-Domain Mode */}
      <div
        className={`md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2 transition-colors ${
          zeroPiiMode
            ? "border-blue-500/45 bg-blue-500/[0.04]"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={zeroPiiMode}
            onChange={(e) => {
              const checked = e.target.checked;
              onChangeZeroPiiMode(checked);
              try {
                localStorage.setItem("ea_teacher_zero_pii_pref", String(checked));
              } catch {}
            }}
            className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
          />
          <div className="text-left">
            <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5 flex-wrap">
              <KeyRound className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Modalità Pseudonimizzazione per questa classe (solo codice anonimo)</span>
            </span>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
              Gli studenti entrano solo con PIN e codice assegnato (es. <code className="font-mono text-blue-700 dark:text-blue-300">3B-02</code>): zero nomi ed email sul cloud. La decodifica resta cifrata solo sul tuo PC.
            </p>
          </div>
        </label>
        {zeroPiiMode && (
          <div className="pl-6 space-y-2.5 pt-2 border-t border-slate-200/90 dark:border-white/[0.07] text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {targetClasses.length > 0 && missingClasses.length > 0 ? (
                <span id="teacher-zeropii-status" role="alert" className="text-amber-700 dark:text-amber-300 font-medium">
                  Manca il registro di pseudonimizzazione locale per: <b className="font-mono">{missingClasses.join(", ")}</b> — crea i codici prima di avviare la prova.
                </span>
              ) : targetClasses.length > 0 ? (
                <span id="teacher-zeropii-status" role="status" className="text-blue-700 dark:text-blue-300/95">
                  Registro pronto per <b className="font-mono">{targetClasses.join(", ")}</b> ({readyCount} codici pronti in locale).
                </span>
              ) : zeroPiiDecodedCount > 0 ? (
                <span id="teacher-zeropii-status" role="status" className="text-blue-700 dark:text-blue-300/90">
                  Chiave locale attiva: {sortedLocalRosters.length} classi ({zeroPiiDecodedCount} codici pronti). Seleziona una classe qui sotto:
                </span>
              ) : (
                <span id="teacher-zeropii-status" role="alert" className="text-amber-700 dark:text-amber-300/90">
                  Genera o carica prima i codici della classe per stampare i talloncini.
                </span>
              )}
              <button
                type="button"
                onClick={() => onOpenZeroPiiModal(firstMissingClass)}
                className={`px-3 py-1.5 rounded-lg font-semibold text-[11px] cursor-pointer transition-colors border ${
                  missingClasses.length > 0
                    ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-500/35"
                    : "bg-blue-500/15 hover:bg-blue-500/25 text-blue-800 dark:text-blue-200 border-blue-500/35"
                }`}
              >
                {firstMissingClass ? `Crea registro per ${firstMissingClass}` : "Registri e talloncini Pseudonimizzazione"}
              </button>
            </div>
            {sortedLocalRosters.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#6F7B91] mr-0.5">
                  Seleziona classe:
                </span>
                {sortedLocalRosters.map((r) => {
                  const cls = normalizeClassLabel(r.className);
                  const isSelected = targetClasses.includes(cls);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggleTargetRosterClass(cls)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-blue-500 text-white border-blue-400"
                          : "bg-white dark:bg-[#131820] text-slate-600 dark:text-[#A3AFBF] border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 hover:text-slate-900 dark:hover:text-white"
                      }`}
                      title={
                        isSelected
                          ? `Rimuovi ${cls} dalle classi ammesse`
                          : `Aggiungi ${cls} (${r.entries.length} alunni) alle classi ammesse`
                      }
                    >
                      {cls}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* BES / DSA Session Inclusivity Controls */}
      <div className="md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl space-y-2.5 text-left">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8]">
            Strumenti didattici BES / DSA (sessione)
          </span>
          <div
            role="group"
            aria-label="Tempo aggiuntivo BES e DSA"
            onKeyDown={handleSegmentedKeyDown}
            className="flex items-center gap-1"
          >
            {([0, 25, 50] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                aria-pressed={besExtraTimePercent === pct}
                onClick={() => onChangeBesExtraTimePercent(pct)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer border transition-colors ${
                  besExtraTimePercent === pct
                    ? "bg-slate-200/80 dark:bg-[#242D3B] border-blue-500/40 text-blue-700 dark:text-blue-300"
                    : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {pct === 0 ? "Tempo std" : `+${pct}%`}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <label className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-[#131820] border border-slate-200/90 dark:border-white/[0.07] cursor-pointer">
            <input
              type="checkbox"
              checked={besReduceDistractors}
              onChange={(e) => onChangeBesReduceDistractors(e.target.checked)}
              className="w-3.5 h-3.5 accent-blue-500 rounded cursor-pointer shrink-0"
            />
            <span className="text-slate-700 dark:text-[#C6D0DF] text-[11px] font-medium">
              Riduci distrattori crocette (4 → 3)
            </span>
          </label>
          <label className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-[#131820] border border-slate-200/90 dark:border-white/[0.07] cursor-pointer">
            <input
              type="checkbox"
              checked={besAutoOpenBar}
              onChange={(e) => onChangeBesAutoOpenBar(e.target.checked)}
              className="w-3.5 h-3.5 accent-blue-500 rounded cursor-pointer shrink-0"
            />
            <span className="text-slate-700 dark:text-[#C6D0DF] text-[11px] font-medium">
              Apri barra leggibilità all&apos;avvio
            </span>
          </label>
        </div>
      </div>

      {/* Optional Question Read-Aloud Toggle (High-Quality Neural Voice for BES/DSA) */}
      <div
        className={`md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2 transition-colors ${
          allowQuestionReadAloud
            ? "border-blue-500/35"
            : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
        }`}
      >
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={allowQuestionReadAloud}
            onChange={(e) => {
              const checked = e.target.checked;
              onChangeAllowQuestionReadAloud(checked);
              if (!checked && previewVoiceState !== "idle") onStopVoicePreview();
            }}
            className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
          />
          <div className="text-left">
            <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Lettura vocale domande (voce naturale HD)</span>
            </span>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
              Mostra il pulsante «Ascolta» su domande, sintesi e glossario (attivabile anche dal vivo).
            </p>
          </div>
        </label>
        {allowQuestionReadAloud && (
          <div className="pt-2 border-t border-slate-200/90 dark:border-white/[0.07] flex items-center justify-between flex-wrap gap-2 text-[11px] pl-6">
            <div
              role="group"
              aria-label="Scelta voce lettura domande"
              onKeyDown={handleSegmentedKeyDown}
              className="flex items-center gap-1.5"
            >
              <span className="text-slate-600 dark:text-[#8E9AAE]">Voce:</span>
              {TTS_VOICE_OPTIONS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={previewVoiceName === v.id}
                  onClick={() => {
                    onChangePreviewVoiceName(v.id);
                    if (previewVoiceState !== "idle") onStopVoicePreview();
                  }}
                  className={`px-2 py-0.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                    previewVoiceName === v.id
                      ? "bg-slate-200/80 dark:bg-[#242D3B] border-blue-500/40 text-blue-700 dark:text-blue-300"
                      : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onPreviewReadAloudVoice(previewVoiceName)}
              className={`px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                previewVoiceState !== "idle"
                  ? "bg-amber-500/15 border-amber-400/40 text-amber-800 dark:text-amber-200"
                  : "bg-slate-100 dark:bg-[#1B222D] border-blue-500/35 text-blue-800 dark:text-blue-200 hover:bg-slate-200/80 dark:hover:bg-[#242D3B]"
              }`}
              title="Ascolta un breve esempio della voce naturale ad alta qualità"
            >
              {previewVoiceState === "loading" ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : previewVoiceState === "playing" ? (
                <Square className="w-3 h-3 fill-current" />
              ) : (
                <Volume2 className="w-3 h-3" />
              )}
              <span>
                {previewVoiceState === "loading"
                  ? "Generazione..."
                  : previewVoiceState === "playing"
                  ? "Ferma prova"
                  : "Prova voce"}
              </span>
            </button>
          </div>
        )}
      </div>
    </>
  );
};

export default TeacherSessionControlsGrid;
