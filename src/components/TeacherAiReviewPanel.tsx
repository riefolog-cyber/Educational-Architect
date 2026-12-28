import React from "react";
import {
  AlertCircle,
  Check,
  CheckCircle,
  Download,
  PlusCircle,
  RefreshCw,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import type { ExamCorrectionResult } from "../utils/examStructureRepair";
import { downloadTextFile, libraryFilename } from "../utils/examLibrary";
import { isWorkbookExamData, safeParseJson, sanitizeAiHtml } from "../utils";

export interface TeacherAiAnalysisState {
  reviewHtml: string;
  suggestions: string[];
  proposedAdditions?: Array<{
    type: string;
    title: string;
    description: string;
    preview: string;
  }>;
  optimizedJson: string;
}

export interface TeacherExtensionResultState {
  summary: string;
  addedItems: Array<{ type: string; title: string; previewText: string }>;
}

export interface TeacherPreviousJsonBackup {
  json: string;
  title: string;
  reason: string;
}

export interface TeacherAiReviewPanelProps {
  section: "pre_workload" | "analysis_result";
  jsonText?: string;
  materia?: string;
  validationError?: string;
  canAutoRepair?: boolean;
  onAutoCorrect?: (interactive?: boolean) => void;
  autoCorrectionNotice?: ExamCorrectionResult | null;
  onDismissAutoCorrectionNotice?: () => void;
  lastExtensionResult?: TeacherExtensionResultState | null;
  previousJsonBackup?: TeacherPreviousJsonBackup | null;
  onUndoPreviousJson?: () => void;
  librarySaving?: boolean;
  onSaveUpdatedToLibrary?: () => void;
  showExtendCard?: boolean;
  onToggleExtendCard?: () => void;
  isExtending?: boolean;
  extendPrompt?: string;
  onExtendPromptChange?: (val: string) => void;
  onExtendExam?: (customInstructionOverride?: string, additionType?: string) => void;
  aiAnalysis?: TeacherAiAnalysisState | null;
  onDismissAiAnalysis?: () => void;
  onApplyOptimizedCode?: () => void;
}

export default function TeacherAiReviewPanel({
  section,
  jsonText = "",
  materia = "",
  validationError = "",
  canAutoRepair = false,
  onAutoCorrect,
  autoCorrectionNotice = null,
  onDismissAutoCorrectionNotice,
  lastExtensionResult = null,
  previousJsonBackup = null,
  onUndoPreviousJson,
  librarySaving = false,
  onSaveUpdatedToLibrary,
  showExtendCard = false,
  onToggleExtendCard,
  isExtending = false,
  extendPrompt = "",
  onExtendPromptChange,
  onExtendExam,
  aiAnalysis = null,
  onDismissAiAnalysis,
  onApplyOptimizedCode,
}: TeacherAiReviewPanelProps) {
  if (section === "analysis_result") {
    if (!aiAnalysis) return null;
    return (
      <div className="p-4 bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/25 rounded-xl text-left space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/90 dark:border-white/[0.07] pb-2.5">
          <div className="flex items-center gap-2 text-slate-900 dark:text-[#F3F5F8] font-semibold text-xs">
            <Wand2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
            <span>Resoconto docimologico e suggerimenti criteri</span>
          </div>
          <button
            type="button"
            onClick={onDismissAiAnalysis}
            className="text-[11px] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
          >
            Chiudi
          </button>
        </div>

        <div
          className="text-xs text-slate-700 dark:text-[#C6D0DF] space-y-2 leading-relaxed"
          dangerouslySetInnerHTML={{ __html: sanitizeAiHtml(aiAnalysis.reviewHtml) }}
        />

        {aiAnalysis.suggestions && aiAnalysis.suggestions.length > 0 && (
          <div className="space-y-1.5 border-t border-slate-200/80 dark:border-white/[0.06] pt-2.5">
            <p className="text-[11px] font-semibold text-slate-600 dark:text-[#A3AFBF]">Consigli rapidi</p>
            <ul className="list-disc list-inside text-xs text-[#4338CA] dark:text-[#818CF8] space-y-1">
              {aiAnalysis.suggestions.map((s: string, idx: number) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          </div>
        )}

        {aiAnalysis.proposedAdditions && aiAnalysis.proposedAdditions.length > 0 && (
          <div className="space-y-2 border-t border-slate-200/80 dark:border-white/[0.06] pt-2.5">
            <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 font-semibold text-xs">
              <CheckCircle className="w-3.5 h-3.5" />
              <span>Modifiche e quesiti proposti</span>
            </div>
            <div className="space-y-1.5">
              {aiAnalysis.proposedAdditions.map((item, idx) => (
                <div key={idx} className="p-2.5 rounded-lg bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs">
                  <span className="font-semibold text-blue-700 dark:text-blue-300 block">{item.title}</span>
                  {item.description && <p className="text-[11px] text-slate-600 dark:text-[#A3AFBF] mt-0.5">{item.description}</p>}
                  {item.preview && (
                    <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono mt-1 bg-slate-100 dark:bg-[#0C0F14] p-1.5 rounded">
                      &quot;{item.preview}&quot;
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {aiAnalysis.optimizedJson && (
          <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-col gap-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs text-slate-700 dark:text-[#C6D0DF] font-semibold">
                Esame ottimizzato pronto
              </span>
              <button
                type="button"
                onClick={onApplyOptimizedCode}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Applica modifiche</span>
              </button>
            </div>
            <pre className="p-2.5 bg-white dark:bg-[#131820] border border-slate-200/90 dark:border-white/[0.07] rounded-lg text-[10px] font-mono text-blue-700 dark:text-blue-300 max-h-[160px] overflow-y-auto whitespace-pre-wrap">
              {aiAnalysis.optimizedJson}
            </pre>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {/* Validation Error Message */}
      {validationError && (
        <div className="space-y-2">
          <p
            id="teacher-json-validation-error"
            role="alert"
            className="p-2.5 rounded-lg bg-red-500/5 text-red-700 dark:text-red-400 border border-red-500/10 text-[11px] flex items-start gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </p>

          {(canAutoRepair || validationError.includes("Struttura non riconosciuta") || validationError.includes("Mancano 'sections'")) && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-left space-y-2.5 shadow-sm">
              <div className="flex items-start gap-2">
                <Wand2 className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Correzione Automatica Struttura Disponibile (con Avviso)
                  </p>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Rilevata struttura non standard (ad es. lista di domande senza &apos;sections&apos; o &apos;multipleChoice&apos;, chiavi in italiano o campi da normalizzare). Clicca in basso per adattare e correggere istantaneamente l&apos;esame nel formato ufficiale.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAutoCorrect?.(true)}
                className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 text-[#0C0F14] font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Correggi e adatta automaticamente la struttura (con avviso)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Auto-Correction Applied Notice Banner */}
      {autoCorrectionNotice && (() => {
        const hasKeyWarnings =
          Array.isArray(autoCorrectionNotice.warnings) && autoCorrectionNotice.warnings.length > 0;
        return (
          <div
            role={hasKeyWarnings ? "alert" : "status"}
            className={`p-3.5 rounded-xl text-left space-y-2.5 shadow-md border ${
              hasKeyWarnings
                ? "bg-amber-50/90 dark:bg-amber-950/40 border-amber-500/40"
                : "bg-blue-50/90 dark:bg-blue-950/40 border-blue-500/30"
            }`}
          >
            <div
              className={`flex items-start justify-between gap-2 pb-2 border-b ${
                hasKeyWarnings ? "border-amber-500/20" : "border-blue-500/15"
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`p-1 rounded-md ${
                    hasKeyWarnings
                      ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      : "bg-blue-500/20 text-blue-700 dark:text-blue-400"
                  }`}
                >
                  {hasKeyWarnings ? (
                    <AlertCircle className="w-4 h-4" />
                  ) : (
                    <CheckCircle className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-xs font-bold ${
                        hasKeyWarnings ? "text-amber-700 dark:text-amber-300" : "text-blue-700 dark:text-blue-300"
                      }`}
                    >
                      {hasKeyWarnings
                        ? "Correzione Applicata — Verifica Chiavi Richiesta"
                        : "Avviso: Correzione Automatica Effettuata con Successo"}
                    </span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded border font-bold ${
                        hasKeyWarnings
                          ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/30"
                          : "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-500/30"
                      }`}
                    >
                      Formato {autoCorrectionNotice.detectedType}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5">
                    {autoCorrectionNotice.summaryNotice}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissAutoCorrectionNotice}
                className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs p-1 cursor-pointer"
                title="Chiudi avviso"
                aria-label="Chiudi avviso correzione automatica"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {hasKeyWarnings && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1">
                <p className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300">
                  ⚠️ Chiavi Mancanti da Controllare ({autoCorrectionNotice.warnings!.length}):
                </p>
                <ul className="space-y-1 text-[11px] text-amber-900 dark:text-amber-100/90 pl-1">
                  {autoCorrectionNotice.warnings!.map((w, wIdx) => (
                    <li key={wIdx} className="flex items-start gap-1.5">
                      <span className="text-amber-700 dark:text-amber-400 font-bold">!</span>
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {autoCorrectionNotice.changes && autoCorrectionNotice.changes.length > 0 && (
              <div className="space-y-1">
                <p
                  className={`text-[10px] uppercase font-bold ${
                    hasKeyWarnings ? "text-amber-700 dark:text-amber-400/80" : "text-blue-700 dark:text-blue-400/80"
                  }`}
                >
                  Modifiche di Adattamento Applicate:
                </p>
                <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 pl-1">
                  {autoCorrectionNotice.changes
                    .filter((c) => !c.startsWith("⚠️"))
                    .map((change, cIdx) => (
                      <li key={cIdx} className="flex items-start gap-1.5">
                        <span className="text-blue-700 dark:text-blue-400 font-bold">✓</span>
                        <span>{change}</span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <div
              className={`pt-1.5 border-t flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400 ${
                hasKeyWarnings ? "border-amber-500/15" : "border-blue-500/10"
              }`}
            >
              <span>
                {hasKeyWarnings
                  ? "Controlla i campi 'correctIndex' evidenziati prima di attivare la sessione."
                  : "Struttura esame convalidata e pronta per l'attivazione."}
              </span>
              <button
                type="button"
                onClick={onDismissAutoCorrectionNotice}
                className={`${
                  hasKeyWarnings ? "text-amber-700 dark:text-amber-300" : "text-blue-700 dark:text-blue-400"
                } hover:underline font-semibold`}
              >
                Nascondi avviso
              </button>
            </div>
          </div>
        );
      })()}

      {/* Undo / Changes Applied Notice Banner */}
      {(lastExtensionResult || previousJsonBackup) && (
        <div className="p-3.5 bg-blue-50/90 dark:bg-blue-950/40 border border-blue-500/35 rounded-xl text-left space-y-2.5 animate-fadeIn shadow-md">
          <div className="flex items-start justify-between gap-2 border-b border-blue-500/20 pb-2">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <div>
                <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                  {lastExtensionResult?.summary || "Modifiche applicate all'esame con successo!"}
                </span>
                {previousJsonBackup && (
                  <p className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Stato salvato ({previousJsonBackup.reason}). Puoi annullare la modifica in qualsiasi momento.
                  </p>
                )}
              </div>
            </div>
            {previousJsonBackup && (
              <button
                type="button"
                onClick={onUndoPreviousJson}
                className="px-2.5 py-1 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-sm shrink-0"
                title="Annulla l'ultima modifica e ripristina la versione precedente dell'esame"
              >
                <Undo2 className="w-3 h-3" />
                <span>Annulla Modifica</span>
              </button>
            )}
          </div>

          {lastExtensionResult?.addedItems && lastExtensionResult.addedItems.length > 0 && (
            <div className="space-y-1.5 pt-0.5">
              <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-400/90 tracking-wider">
                Elementi Nuovi Integrati ({lastExtensionResult.addedItems.length}):
              </span>
              <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1">
                {lastExtensionResult.addedItems.map((item, itIdx) => (
                  <div key={itIdx} className="p-2 rounded-lg bg-slate-200/70 dark:bg-black/40 border border-blue-500/20 text-xs text-slate-800 dark:text-slate-200">
                    <div className="flex items-center gap-1.5 font-bold text-blue-700 dark:text-blue-300">
                      <Check className="w-3 h-3 shrink-0" />
                      <span>{item.title}</span>
                    </div>
                    {item.previewText && (
                      <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-1 line-clamp-3 italic">
                        &quot;{item.previewText}&quot;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-blue-500/20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onSaveUpdatedToLibrary}
                disabled={librarySaving}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer transition-all shadow-md shadow-blue-600/20 disabled:opacity-50"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{librarySaving ? "Salvataggio..." : "Salva l'esame aggiornato in Libreria"}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile(libraryFilename(materia || "verifica_esame_aggiornata"), jsonText)}
                className="px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer transition-all"
                title="Scarica subito il file JSON aggiornato con tutte le nuove domande"
              >
                <Download className="w-3 h-3" />
                <span>Scarica JSON</span>
              </button>
            </div>
            <span className="text-[10px] text-blue-700 dark:text-blue-400 font-medium">
              ✓ Contenuti integrati nell&apos;editor: pronto per salvataggio o avvio prova
            </span>
          </div>
        </div>
      )}

      {/* OPTION: Add other content not contained in the loaded JSON with AI */}
      {jsonText.trim() && (
        <div className="p-4 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl text-left space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.06] pb-2.5">
            <div className="flex items-center gap-2 text-slate-900 dark:text-[#F3F5F8] font-semibold text-xs">
              <PlusCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Arricchisci la verifica con l&apos;IA</span>
            </div>
            <button
              type="button"
              onClick={onToggleExtendCard}
              className="text-[11px] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
            >
              {showExtendCard ? "Riduci" : "Espandi"}
            </button>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
            Aggiungi nuovi quesiti o rubriche direttamente nel JSON mantenendo intatte le domande attuali.
          </p>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isExtending}
              onClick={() => onExtendExam?.("Aggiungi 1 domanda a risposta aperta stimolante e articolata, con criteri di valutazione analitici (rubrica per la correzione automatica IA).", "open_ended")}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              + 1 domanda aperta
            </button>
            <button
              type="button"
              disabled={isExtending}
              onClick={() => onExtendExam?.("Aggiungi 2 nuove domande a risposta multipla (4 alternative plausibili ciascuna con una sola corretta ed id progressivo) coerenti con l'argomento dell'esame.", "multiple_choice")}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              + 2 crocette
            </button>
            <button
              type="button"
              disabled={isExtending}
              onClick={() => {
                const parsedPreview = safeParseJson(jsonText);
                const isWorkbook = isWorkbookExamData(parsedPreview);
                if (isWorkbook) {
                  onExtendExam?.("Aggiungi una domanda di riflessione critica all'interno delle sezioni del Workbook con criteri di valutazione.", "reflection");
                } else {
                  onExtendExam?.("Aggiungi 1 domanda a risposta aperta di riflessione critica e personale collegata all'esperienza o all'attualità per stimolare il giudizio autonomo dello studente, inserendola nell'array 'openEnded' con criteri di correzione.", "open_ended");
                }
              }}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              + 1 riflessione critica
            </button>
            <button
              type="button"
              disabled={isExtending}
              onClick={() => onExtendExam?.("Arricchisci i criteri di valutazione docimologici dell'esame aggiungendo rubriche di valutazione analitiche sia per le domande aperte che per le riflessioni, per guidare con massima equità la correzione automatica dell'IA.", "criteria")}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-[#4338CA] dark:text-[#818CF8] hover:text-amber-800 dark:hover:text-amber-200 border border-[#818CF8]/25 text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              + Rubriche e criteri IA
            </button>
          </div>

          <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06]">
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Istruzioni per aggiungere nuovi quesiti con IA"
                value={extendPrompt}
                onChange={(e) => onExtendPromptChange?.(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    onExtendExam?.();
                  }
                }}
                placeholder="Descrivi cosa aggiungere (es. 2 quesiti sulle cause storiche)..."
                className="flex-1 px-3 py-2 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#F3F5F8] text-xs placeholder:text-slate-400 dark:placeholder:text-[#5F6C82] outline-none focus:border-blue-400/70"
              />
              <button
                type="button"
                disabled={isExtending || !extendPrompt.trim()}
                onClick={() => onExtendExam?.()}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                {isExtending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Integrazione...</span>
                  </>
                ) : (
                  <>
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Aggiungi</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
