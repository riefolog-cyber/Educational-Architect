import React from "react";
import { Trash2, Loader2, Image as ImageIcon } from "lucide-react";
import {
  normalizeQuestionImage,
  type LinkedFormPayload,
  type LinkedFormQuestion,
} from "../utils/googleFormsLink";

function kindBadgeLabel(q: LinkedFormQuestion): string {
  if (q.kind === "grid") return "Griglia";
  if (q.kind === "scale") return "Scala";
  if (q.kind === "checkbox" || q.choiceType === "CHECKBOX") return "Caselle";
  if (q.choiceType === "DROP_DOWN") return "Menu a tendina";
  if (q.kind === "mc") return "Scelta multipla";
  if (q.inputType === "date" || q.inputType === "datetime") return "Data";
  if (q.inputType === "time") return "Ora";
  if (q.shortAnswer) return "Testo breve";
  return "Paragrafo";
}

function letter(index: number) {
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

export interface GoogleFormsLinkedPreviewProps {
  linked: LinkedFormPayload;
  answers: Record<string, number | null>;
  choiceQuestions: LinkedFormQuestion[];
  keyedChoiceCount: number;
  unkeyedChoiceCount: number;
  activeOnlyUnkeyed: boolean;
  onToggleOnlyUnkeyed: () => void;
  onClearAllAnswers: () => void;
  onResetAll: () => void;
  onPickImageFor: (questionId: string) => void;
  onRemoveImage: (questionId: string) => void;
  onToggleAnswer: (questionId: string, optionIndex: number) => void;
  onClearAnswer: (questionId: string) => void;
  uploadingImageId: string | null;
  busy: boolean;
  imageBusy: boolean;
}

const GoogleFormsLinkedPreview: React.FC<GoogleFormsLinkedPreviewProps> = ({
  linked,
  answers,
  choiceQuestions,
  keyedChoiceCount,
  unkeyedChoiceCount,
  activeOnlyUnkeyed,
  onToggleOnlyUnkeyed,
  onClearAllAnswers,
  onResetAll,
  onPickImageFor,
  onRemoveImage,
  onToggleAnswer,
  onClearAnswer,
  uploadingImageId,
  busy,
  imageBusy,
}) => {
  return (
    <div className="rounded-2xl bg-blue-500/5 border border-blue-500/25 p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-blue-800 dark:text-blue-200 truncate">{linked.title}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">
            {linked.questions.length} domande lette
            {linked.questions.some((q) => q.image) ? (
              <span className="ml-1 text-sky-700 dark:text-sky-300">
                · 🖼 {linked.questions.filter((q) => q.image).length} immagini
              </span>
            ) : null}
            {linked.keySource && linked.keyedCount ? (
              <span className="ml-1 font-semibold text-blue-700 dark:text-blue-400">
                · ✅ {linked.keyedCount} corrette lette da {linked.keySource === "api" ? "API Google" : "Apps Script"}
              </span>
            ) : null}
            {choiceQuestions.length > 0 &&
              (keyedChoiceCount > 0 ? (
                <span
                  className={`ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded font-mono font-bold ${
                    unkeyedChoiceCount === 0
                      ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                      : "bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30"
                  }`}
                >
                  Chiavi quiz: {keyedChoiceCount}/{choiceQuestions.length}
                </span>
              ) : (
                <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded font-semibold bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-500/30">
                  Questionario fedele (opzioni interattive)
                </span>
              ))}
            {linked.description ? " · descrizione disponibile" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onResetAll}
          disabled={busy || imageBusy}
          className="text-[10px] text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-40"
        >
          <Trash2 className="w-3 h-3" />
          Svuota
        </button>
      </div>

      {choiceQuestions.length > 0 && keyedChoiceCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-white/5">
          <div className="flex flex-wrap items-center gap-1.5">
            {unkeyedChoiceCount > 0 && (
              <button
                type="button"
                onClick={onToggleOnlyUnkeyed}
                className={`text-[10px] px-2 py-1 rounded-lg border transition-colors cursor-pointer font-semibold ${
                  activeOnlyUnkeyed
                    ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-400/50"
                    : "bg-white dark:bg-[#131820]/70 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-amber-400/40 hover:text-amber-800 dark:hover:text-amber-200"
                }`}
              >
                {activeOnlyUnkeyed
                  ? `Mostra tutte (${linked.questions.length})`
                  : `Solo senza chiave (${unkeyedChoiceCount})`}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClearAllAnswers}
            title="Rimuove tutte le chiavi quiz per importare il modulo come questionario interattivo"
            className="text-[10px] px-2 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 hover:border-blue-400/40 bg-white dark:bg-[#131820]/70 transition-colors cursor-pointer"
          >
            Rimuovi tutte le chiavi (Questionario)
          </button>
        </div>
      )}

      {linked.importedVia === "script" && !linked.scriptVersion && (
        <p className="text-[10px] text-amber-800 dark:text-amber-200/90 bg-amber-500/5 border border-amber-500/20 rounded-xl p-2 leading-relaxed">
          Lo script non dichiara la sua versione: il deployment sta eseguendo una copia vecchia del codice.
          In Apps Script fai <b className="text-amber-900 dark:text-amber-100">Distribuisci → Gestisci distribuzioni → ✏️ →
          “Nuova versione” → Distribuisci</b>.
        </p>
      )}

      {linked.importedVia === "script" && !linked.questions.some((q) => q.image) && (
        <p className="text-[10px] text-amber-800 dark:text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2 leading-relaxed">
          Nessuna immagine letta dal modulo. Se le figure sono messe <i>dentro</i> una domanda,
          Apps Script non le vede: premi <b className="text-amber-900 dark:text-amber-100">Immagine</b> sulla domanda e allega il
          file (vale anche per i moduli privati).
        </p>
      )}

      {linked.skipped.length > 0 && (
        <ul className="text-[10px] text-amber-800/90 dark:text-amber-200/80 bg-amber-500/5 border border-amber-500/20 rounded-xl p-2 pl-6 list-disc space-y-0.5">
          {linked.skipped.slice(0, 6).map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      )}

      {linked.description && (
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
          {linked.description}
        </div>
      )}

      <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
        {linked.questions.map((q, i) => {
          const isChoice = (q.kind === "mc" || q.kind === "checkbox") && q.options.length >= 2;
          const hasChoiceKey =
            isChoice &&
            typeof answers[q.id] === "number" &&
            (answers[q.id] as number) >= 0 &&
            (answers[q.id] as number) < q.options.length;
          if (activeOnlyUnkeyed && (!isChoice || hasChoiceKey)) return null;
          const prevSection = i > 0 ? linked.questions[i - 1].section : undefined;
          const showSectionHeader = Boolean(q.section && (activeOnlyUnkeyed || q.section !== prevSection));
          return (
            <React.Fragment key={q.id}>
              {showSectionHeader && (
                <div className="px-2.5 py-2 rounded-xl bg-blue-500/10 border border-blue-500/25 space-y-0.5">
                  <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300">{q.section}</p>
                  {q.sectionDescription && (
                    <p className="text-[10px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {q.sectionDescription}
                    </p>
                  )}
                </div>
              )}

              {q.introBlocks && q.introBlocks.length > 0 && (
                <div className="space-y-1.5">
                  {q.introBlocks.map((blk, bIdx) => (
                    <div
                      key={bIdx}
                      className="px-2.5 py-2 rounded-xl bg-sky-500/8 border border-sky-500/20 space-y-0.5"
                    >
                      {blk.title && (
                        <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-200 whitespace-pre-line">
                          {blk.title}
                        </p>
                      )}
                      {blk.body && (
                        <p className="text-[10px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {blk.body}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div
                className={`p-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border space-y-1.5 ${
                  isChoice && !hasChoiceKey && keyedChoiceCount > 0 ? "border-amber-500/35" : "border-[#DCE2EC] dark:border-white/10"
                }`}
              >
                <div className="flex items-start gap-1.5">
                  <span className="text-[10px] font-mono text-slate-500 pt-0.5">{i + 1}.</span>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-snug whitespace-pre-line">
                      {q.question}
                      {q.required && <span className="text-rose-700 dark:text-rose-400 font-bold ml-1">*</span>}
                    </p>
                    {q.description && (
                      <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                        {q.description}
                      </p>
                    )}
                    {q.kind === "grid" && q.grid && q.grid.rows.length > 0 && q.grid.columns.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-[#DCE2EC] dark:border-white/10 bg-white dark:bg-[#131820]/70 mt-1">
                        <table className="w-full border-collapse text-left text-[10px]">
                          <thead>
                            <tr className="border-b border-[#DCE2EC] dark:border-white/10 bg-slate-50 dark:bg-[#0C0F14]/60">
                              <th className="py-1.5 px-2 text-slate-600 dark:text-slate-400 font-semibold">
                                Griglia ({q.grid.rows.length} righe)
                              </th>
                              {q.grid.columns.map((col, ci) => (
                                <th key={ci} className="py-1.5 px-1.5 text-center text-slate-700 dark:text-slate-300 font-semibold whitespace-nowrap">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {q.grid.rows.slice(0, 5).map((r, ri) => (
                              <tr key={ri} className="border-b border-slate-200/80 dark:border-white/5 last:border-b-0">
                                <td className="py-1 px-2 text-slate-700 dark:text-slate-300">{r}</td>
                                {q.grid!.columns.map((_, ci) => (
                                  <td key={ci} className="py-1 px-1.5 text-center">
                                    <span
                                      className={`inline-block w-3 h-3 ${
                                        q.grid?.type === "CHECKBOX" ? "rounded-sm" : "rounded-full"
                                      } border border-slate-500`}
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                            {q.grid.rows.length > 5 && (
                              <tr>
                                <td colSpan={q.grid.columns.length + 1} className="py-1 px-2 text-slate-500 italic">
                                  … e altre {q.grid.rows.length - 5} righe (tutte interattive in anteprima e prova)
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {q.kind === "scale" && q.scale && q.scale.high >= q.scale.low && (
                      <div className="mt-1 px-2 py-1.5 rounded-lg border border-[#DCE2EC] dark:border-white/10 bg-white dark:bg-[#131820]/70 flex flex-wrap items-center gap-2 text-[10px] text-slate-700 dark:text-slate-300">
                        {q.scale.lowLabel && (
                          <span className="text-slate-600 dark:text-slate-400">{q.scale.lowLabel}</span>
                        )}
                        <div className="flex items-center gap-1">
                          {Array.from(
                            { length: Math.min(12, q.scale.high - q.scale.low + 1) },
                            (_, idx) => q.scale!.low + idx
                          ).map((val) => (
                            <span
                              key={val}
                              className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70 font-mono text-[10px] text-slate-800 dark:text-slate-200"
                            >
                              {val}
                            </span>
                          ))}
                        </div>
                        {q.scale.highLabel && (
                          <span className="text-slate-600 dark:text-slate-400">{q.scale.highLabel}</span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-[9px] uppercase font-bold px-1.5 py-0.5 rounded border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400">
                    {kindBadgeLabel(q)}
                  </span>
                </div>

                {(() => {
                  const safeImage = normalizeQuestionImage(q.image);
                  return safeImage ? (
                    <div className="flex items-start gap-2 pl-4">
                      <img
                        src={safeImage}
                        alt="Figura della domanda"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="max-h-24 w-auto max-w-full rounded-lg border border-[#DCE2EC] dark:border-white/10 bg-white p-1 object-contain"
                      />
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPickImageFor(q.id)}
                          disabled={imageBusy}
                          className="text-[10px] px-1.5 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-40"
                        >
                          Sostituisci
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveImage(q.id)}
                          className="text-[10px] px-1.5 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                        >
                          Rimuovi
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPickImageFor(q.id)}
                      disabled={imageBusy}
                      title="Allega la figura di questa domanda (pittogramma, schema, immagine)"
                      className="ml-4 inline-flex items-center gap-1 text-[10px] px-1.5 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-40"
                    >
                      {uploadingImageId === q.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <ImageIcon className="w-3 h-3" />
                      )}
                      Immagine
                    </button>
                  );
                })()}

                {isChoice && (
                  <div className="flex flex-wrap gap-1 pl-4">
                    {q.options.map((opt, oi) => {
                      const active = answers[q.id] === oi;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => onToggleAnswer(q.id, oi)}
                          title={active ? "Rimuovi la risposta corretta" : "Segna come risposta corretta"}
                          className={`text-[10px] px-1.5 py-1 rounded-lg border transition-colors cursor-pointer max-w-full truncate ${
                            active
                              ? "bg-blue-500 text-blue-950 border-blue-400 font-bold"
                              : "bg-white dark:bg-[#131820] text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                          }`}
                        >
                          <span className="font-mono mr-1">{letter(oi)}</span>
                          {opt}
                        </button>
                      );
                    })}
                    {q.hasOther && (
                      <span className="text-[10px] px-1.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-400 italic">
                        + Altro…
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onClearAnswer(q.id)}
                      title="Nessuna chiave quiz: resta una scelta interattiva fedele a Google Moduli"
                      className={`text-[10px] px-1.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        typeof answers[q.id] !== "number" || (answers[q.id] as number) < 0
                          ? "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-400/45 font-semibold"
                          : "border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-blue-800 dark:hover:text-blue-200 hover:border-blue-500/40"
                      }`}
                    >
                      Senza chiave
                    </button>
                  </div>
                )}

                {q.note && (
                  <p className="text-[10px] text-amber-800/90 dark:text-amber-200/80 italic pl-4 whitespace-pre-line">
                    {q.note}
                  </p>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export default GoogleFormsLinkedPreview;
