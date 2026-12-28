import React from "react";
import { Check, CheckCircle, Pencil } from "lucide-react";
import { SavedSubmission } from "../types";
import {
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookReflections,
  evaluateMcSelection,
  extractFibExpected,
  formatMarkdown,
  getFibSentenceParts,
  isFibAnswerCorrect,
  isValidNumericScore,
  safeParseJson,
} from "../utils";

export interface SubmissionAnswersSectionProps {
  submission: SavedSubmission;
  unlockedDomande: any;
  evalObj: any;
  editingItemKey: string | null;
  itemScoreInput: string;
  itemFeedbackInput: string;
  itemRetouchError: string | null;
  savingItemKey: string | null;
  setItemScoreInput: (val: string) => void;
  setItemFeedbackInput: (val: string) => void;
  setItemRetouchError: (val: string | null) => void;
  setEditingItemKey: (val: string | null) => void;
  startItemRetouch: (itemKey: string, score: number | null, feedback: string) => void;
  handleSaveItemRetouch: (kind: "open_ended" | "reflection", questionId: string, itemKey: string) => void;
}

const SubmissionAnswersSection: React.FC<SubmissionAnswersSectionProps> = ({
  submission,
  unlockedDomande,
  evalObj,
  editingItemKey,
  itemScoreInput,
  itemFeedbackInput,
  itemRetouchError,
  savingItemKey,
  setItemScoreInput,
  setItemFeedbackInput,
  setItemRetouchError,
  setEditingItemKey,
  startItemRetouch,
  handleSaveItemRetouch,
}) => {
  const ansObj = safeParseJson(submission.Risposte_Studente) || {};
  const domandeObj = unlockedDomande || safeParseJson(submission.Domande_Esame);

  if (submission.Tipo === "Quiz") {
    const mcqList = collectExamMultipleChoice(domandeObj);
    const oeList = collectQuizOpenEnded(domandeObj);
    const details = evalObj?.openEndedDetails || [];
    const oeEntries = buildSubjectiveReviewEntries(
      oeList,
      details,
      (id) => String(ansObj.oe?.[id] ?? ansObj.openEnded?.[id] ?? ""),
      (d) => d?.questionId ?? d?.id
    );

    return (
      <div className="space-y-4">
        {mcqList.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1">
              Scelta Multipla
            </p>
            {mcqList.map((q: any, idx: number) => {
              const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
              const selectedOptText = sel.hasSelection ? sel.selectedText : "Nessuna data";
              const correctOptText = sel.correctText;
              const isCorrect = sel.isCorrect;

              return (
                <div
                  key={q.id ?? idx}
                  className={`p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border ${
                    !sel.hasCorrectKey
                      ? "border-amber-500/25"
                      : isCorrect
                      ? "border-blue-500/20"
                      : "border-rose-500/20"
                  } rounded-xl space-y-1`}
                >
                  <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">DOMANDA {idx + 1}</p>
                  <p className="text-slate-700 dark:text-slate-300 text-[11px]">{q.question}</p>
                  <div className="mt-2 text-[10px] flex gap-3 flex-wrap">
                    <span className="text-slate-600 dark:text-slate-400">
                      Scelta:{" "}
                      <span
                        className={
                          !sel.hasCorrectKey
                            ? "text-amber-700 dark:text-amber-300"
                            : isCorrect
                            ? "text-blue-700 dark:text-blue-400"
                            : "text-rose-700 dark:text-rose-400"
                        }
                      >
                        {selectedOptText}
                      </span>
                    </span>
                    {!sel.hasCorrectKey ? (
                      <span className="text-amber-700 dark:text-amber-300/90">
                        | 🔒 Chiave protetta / non disponibile
                      </span>
                    ) : !isCorrect && correctOptText ? (
                      <span className="text-slate-500">
                        | Corretta: <span className="text-blue-700 dark:text-blue-400">{correctOptText}</span>
                      </span>
                    ) : null}
                  </div>
                  {q.explanation && (
                    <p className="mt-1.5 p-1.5 bg-slate-100/80 dark:bg-black/30 rounded border border-slate-200/80 dark:border-white/5 text-[10px] text-slate-600 dark:text-slate-400 italic">
                      💡 Spiegazione: {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {oeEntries.length > 0 ? (
          <div className="space-y-2">
            <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1">
              Domande Aperte &amp; Quesiti Strutturati
            </p>
            {oeEntries.map((entry: any, idx: number) => {
              const ansText = entry.answer || "Assente";
              const displayAns = ansText === "[VUOTO]" ? "[Nessuna risposta valida]" : ansText;
              const isMultilineAns = displayAns.includes("\n");
              const qMeta = entry.question;
              const itemBadgeLabel =
                Array.isArray(qMeta?.grid?.rows) && qMeta.grid.rows.length > 0
                  ? `GRIGLIA ${idx + 1}`
                  : Array.isArray(qMeta?.choice?.options) && qMeta.choice.options.length > 0
                  ? String(qMeta.choice.type || "").toUpperCase() === "CHECKBOX"
                    ? `CASELLE DI CONTROLLO ${idx + 1}`
                    : String(qMeta.choice.type || "").toUpperCase() === "DROP_DOWN"
                    ? `ELENCO A DISCESA ${idx + 1}`
                    : `SCELTA ${idx + 1}`
                  : qMeta?.scale && Number.isFinite(Number(qMeta.scale.low))
                  ? `SCALA ${idx + 1}`
                  : qMeta?.inputType === "date" || qMeta?.inputType === "time" || qMeta?.inputType === "datetime"
                  ? `DATA / ORA ${idx + 1}`
                  : qMeta?.shortAnswer === true
                  ? `RISPOSTA BREVE ${idx + 1}`
                  : `DOMANDA APERTA ${idx + 1}`;
              const hasEvaluation = Boolean(entry.detail && isValidNumericScore(entry.detail.score));
              const score = hasEvaluation
                ? Number(String(entry.detail.score).trim().replace(",", "."))
                : null;
              const itemKey = `oe_${entry.id ?? idx}`;
              const isEditing = editingItemKey === itemKey;

              return (
                <div key={entry.id ?? idx} className="p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                      {itemBadgeLabel}
                    </p>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startItemRetouch(itemKey, score, entry.detail?.feedback || "")}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-900/[0.03] dark:bg-white/5 hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-200 border border-[#DCE2EC] dark:border-white/10 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                        title="Modifica manualmente punteggio e giudizio di questo quesito (ricalcola il voto finale)"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Ritocca punteggio</span>
                      </button>
                    )}
                  </div>
                  {entry.question?.question && (
                    <p className="text-slate-700 dark:text-slate-300 text-[11px] mb-1 whitespace-pre-line">{entry.question.question}</p>
                  )}
                  {isMultilineAns ? (
                    <div className="p-2.5 bg-white dark:bg-[#131820]/70 border border-slate-200/80 dark:border-white/5 rounded-lg space-y-1">
                      <p className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
                        Risposta studente:
                      </p>
                      <div className="text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                        {displayAns}
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-600 dark:text-slate-400 italic whitespace-pre-line">
                      Risposta studente: &ldquo;{displayAns}&rdquo;
                    </p>
                  )}

                  {isEditing ? (
                    <div className="p-3 bg-white dark:bg-[#131820] border border-amber-500/30 rounded-lg space-y-2">
                      <div className="flex items-center gap-2">
                        <label className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">
                          Punteggio (0-10):
                        </label>
                        <input
                          type="number"
                          aria-label="Punteggio quesito da 0 a 10"
                          aria-invalid={Boolean(itemRetouchError)}
                          aria-describedby={itemRetouchError ? `retouch-err-${itemKey}` : undefined}
                          min={0}
                          max={10}
                          step={0.5}
                          value={itemScoreInput}
                          onChange={(e) => {
                            setItemScoreInput(e.target.value);
                            if (itemRetouchError) setItemRetouchError(null);
                          }}
                          className="w-20 px-2 py-1 bg-slate-50 dark:bg-[#0C0F14] border border-slate-300 dark:border-white/15 rounded-lg text-slate-900 dark:text-white font-mono text-xs outline-none focus:border-amber-400"
                        />
                      </div>
                      <textarea
                        aria-label="Nota didattica per lo studente"
                        rows={2}
                        value={itemFeedbackInput}
                        onChange={(e) => setItemFeedbackInput(e.target.value)}
                        placeholder="Nota didattica per lo studente (opzionale)..."
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#0C0F14] border border-slate-300 dark:border-white/15 rounded-lg text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-amber-400"
                      />
                      {itemRetouchError && (
                        <p id={`retouch-err-${itemKey}`} role="alert" className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                          {itemRetouchError}
                        </p>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingItemKey === itemKey}
                          onClick={() => handleSaveItemRetouch("open_ended", entry.id, itemKey)}
                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>{savingItemKey === itemKey ? "Salvataggio..." : "Applica e ricalcola"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItemKey(null);
                            setItemRetouchError(null);
                          }}
                          className="px-2 py-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-[11px] cursor-pointer"
                        >
                          Annulla
                        </button>
                      </div>
                    </div>
                  ) : hasEvaluation ? (
                    <div className="p-3 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] rounded-lg text-slate-800 dark:text-[#D7E0EE] text-[11px]">
                      <p className="font-bold text-[9px] text-blue-700 dark:text-blue-400 uppercase">
                        {entry.detail?.teacherEdited ? `Valutazione Docente: (${score}/10)` : `Valutazione IA: (${score}/10)`}
                      </p>
                      <div className="mt-1" dangerouslySetInnerHTML={{ __html: formatMarkdown(entry.detail.feedback) }} />
                    </div>
                  ) : (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg text-amber-800 dark:text-amber-200 text-[11px]">
                      <p className="font-bold text-[9px] uppercase text-amber-700 dark:text-amber-300">Valutazione non disponibile (N.V.)</p>
                      <p className="mt-1">
                        La risposta è stata consegnata ma non è stata corretta dall&apos;IA. Usa &ldquo;Ricalcola Voto&rdquo; oppure clicca &ldquo;Ritocca punteggio&rdquo; qui sopra.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl flex items-center gap-2.5 text-blue-700 dark:text-blue-300 text-xs">
            <CheckCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>
              Prova a sola scelta multipla: non sono presenti domande aperte in questa verifica. Il voto è calcolato al 100% sulla correttezza delle crocette.
            </span>
          </div>
        )}
      </div>
    );
  }

  const sections = domandeObj?.sections || [];
  const wbMcqList = collectExamMultipleChoice(domandeObj);
  const details = evalObj?.reflectionDetails || [];
  const rqList = collectWorkbookReflections(domandeObj);
  const rootFibList = Array.isArray(domandeObj?.fillInTheBlank) ? domandeObj.fillInTheBlank : [];
  const rqEntries = buildSubjectiveReviewEntries(
    rqList,
    details,
    (id) => String(ansObj.wbRq?.[id] ?? ansObj.oe?.[id] ?? ""),
    (d) => d?.id ?? d?.questionId
  );

  const renderFibItems = (fibList: any[]) =>
    fibList.map((fib: any, fIdx: number) => {
      const rawVal = ansObj.wbFib?.[fib.id] ?? ansObj.fib?.[fib.id];
      const val = typeof rawVal === "string" ? rawVal : rawVal?.[0] || "";
      const expected = extractFibExpected(fib);
      const hasExpected = String(expected).trim().length > 0;
      const isCorrect = hasExpected && isFibAnswerCorrect(val, expected, fib.sentence);
      const { before, after } = getFibSentenceParts(fib.sentence, expected);

      return (
        <div key={fib.id ?? fIdx} className="p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-1">
          <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">FIB {fIdx + 1}</p>
          <p className="text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed">
            <span>{before}</span>
            <span
              className={`px-1 rounded font-bold ${
                !hasExpected
                  ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                  : isCorrect
                  ? "bg-blue-500/20 text-blue-700 dark:text-blue-300"
                  : "bg-rose-500/20 text-rose-700 dark:text-rose-300"
              }`}
            >
              [{val || "____"}]
            </span>
            <span>{after}</span>
          </p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            {hasExpected ? (
              <p className="text-[9px] text-slate-500">Accettate: {expected}</p>
            ) : (
              <p className="text-[9px] text-amber-700 dark:text-amber-300/90">🔒 Chiave protetta / non disponibile</p>
            )}
            {hasExpected && isCorrect && val && expected && val.toLowerCase().trim() !== expected.toLowerCase().trim() && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                ✓ Variante/Sinonimo
              </span>
            )}
          </div>
        </div>
      );
    });

  return (
    <div className="space-y-4">
      {wbMcqList.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1">
            Scelta Multipla (Workbook)
          </p>
          {wbMcqList.map((q: any, idx: number) => {
            const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
            const selectedOptText = sel.hasSelection ? sel.selectedText : "Nessuna data";
            const correctOptText = sel.correctText;
            const isCorrect = sel.isCorrect;

            return (
              <div
                key={q.id ?? idx}
                className={`p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border ${
                  !sel.hasCorrectKey
                    ? "border-amber-500/25"
                    : isCorrect
                    ? "border-blue-500/20"
                    : "border-rose-500/20"
                } rounded-xl space-y-1`}
              >
                <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">DOMANDA MC {idx + 1}</p>
                <p className="text-slate-700 dark:text-slate-300 text-[11px]">{q.question}</p>
                <div className="mt-2 text-[10px] flex gap-3 flex-wrap">
                  <span className="text-slate-600 dark:text-slate-400">
                    Scelta:{" "}
                    <span
                      className={
                        !sel.hasCorrectKey
                          ? "text-amber-700 dark:text-amber-300"
                          : isCorrect
                          ? "text-blue-700 dark:text-blue-400"
                          : "text-rose-700 dark:text-rose-400"
                      }
                    >
                      {selectedOptText}
                    </span>
                  </span>
                  {!sel.hasCorrectKey ? (
                    <span className="text-amber-700 dark:text-amber-300/90">
                      | 🔒 Chiave protetta / non disponibile
                    </span>
                  ) : !isCorrect && correctOptText ? (
                    <span className="text-slate-500">
                      | Corretta: <span className="text-blue-700 dark:text-blue-400">{correctOptText}</span>
                    </span>
                  ) : null}
                </div>
                {q.explanation && (
                  <p className="mt-1.5 p-1.5 bg-slate-100/80 dark:bg-black/30 rounded border border-slate-200/80 dark:border-white/5 text-[10px] text-slate-600 dark:text-slate-400 italic">
                    💡 Spiegazione: {q.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {rootFibList.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1 mt-3">
            Completamento (Generale)
          </p>
          {renderFibItems(rootFibList)}
        </div>
      )}

      {sections.length > 0 &&
        sections.map((sec: any, secIdx: number) => {
          const fibList = sec.fillInTheBlank || [];
          return (
            <div key={`sec-${secIdx}`} className="space-y-2">
              {fibList.length > 0 && (
                <>
                  <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1 mt-3">
                    Completamento (Sezione {secIdx + 1})
                  </p>
                  {renderFibItems(fibList)}
                </>
              )}
            </div>
          );
        })}

      <div className="space-y-2">
        <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1 mt-3">
          Riflessioni Critiche
        </p>
        {rqEntries.length === 0 ? (
          <p className="text-[11px] text-slate-500 italic">
            Nessuna riflessione critica presente in questo quaderno.
          </p>
        ) : (
          rqEntries.map((entry: any, idx: number) => {
            const ansText = entry.answer || "Assente";
            const hasEvaluation = Boolean(entry.detail && isValidNumericScore(entry.detail.score));
            const score = hasEvaluation
              ? Number(String(entry.detail.score).trim().replace(",", "."))
              : null;
            const itemKey = `rq_${entry.id ?? idx}`;
            const isEditing = editingItemKey === itemKey;

            return (
              <div key={entry.id ?? idx} className="p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                    RIFLESSIONE CRITICA {idx + 1}
                  </p>
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => startItemRetouch(itemKey, score, entry.detail?.feedback || "")}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-slate-900/[0.03] dark:bg-white/5 hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-200 border border-[#DCE2EC] dark:border-white/10 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                      title="Modifica manualmente punteggio e giudizio di questa riflessione (ricalcola il voto finale)"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Ritocca punteggio</span>
                    </button>
                  )}
                </div>
                {entry.question?.question && (
                  <p className="text-slate-700 dark:text-slate-300 text-[11px] mb-1">{entry.question.question}</p>
                )}
                <p className="text-slate-600 dark:text-slate-400 italic">
                  Risposta studente: &ldquo;{ansText === "[VUOTO]" ? "[Nessuna risposta valida]" : ansText}&rdquo;
                </p>

                {isEditing ? (
                  <div className="p-3 bg-white dark:bg-[#131820] border border-amber-500/30 rounded-lg space-y-2">
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">
                        Punteggio (0-10):
                      </label>
                      <input
                        type="number"
                        aria-label="Punteggio riflessione da 0 a 10"
                        aria-invalid={Boolean(itemRetouchError)}
                        aria-describedby={itemRetouchError ? `retouch-err-${itemKey}` : undefined}
                        min={0}
                        max={10}
                        step={0.5}
                        value={itemScoreInput}
                        onChange={(e) => {
                          setItemScoreInput(e.target.value);
                          if (itemRetouchError) setItemRetouchError(null);
                        }}
                        className="w-20 px-2 py-1 bg-slate-50 dark:bg-[#0C0F14] border border-slate-300 dark:border-white/15 rounded-lg text-slate-900 dark:text-white font-mono text-xs outline-none focus:border-amber-400"
                      />
                    </div>
                    <textarea
                      aria-label="Nota didattica per lo studente"
                      rows={2}
                      value={itemFeedbackInput}
                      onChange={(e) => setItemFeedbackInput(e.target.value)}
                      placeholder="Nota didattica per lo studente (opzionale)..."
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#0C0F14] border border-slate-300 dark:border-white/15 rounded-lg text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-amber-400"
                    />
                    {itemRetouchError && (
                      <p id={`retouch-err-${itemKey}`} role="alert" className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        {itemRetouchError}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingItemKey === itemKey}
                        onClick={() => handleSaveItemRetouch("reflection", entry.id, itemKey)}
                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        <span>{savingItemKey === itemKey ? "Salvataggio..." : "Applica e ricalcola"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItemKey(null);
                          setItemRetouchError(null);
                        }}
                        className="px-2 py-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-[11px] cursor-pointer"
                      >
                        Annulla
                      </button>
                    </div>
                  </div>
                ) : hasEvaluation ? (
                  <div className="p-3 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] rounded-lg text-slate-800 dark:text-[#D7E0EE] text-[11px]">
                    <p className="font-bold text-[9px] text-blue-700 dark:text-blue-400 uppercase">
                      {entry.detail?.teacherEdited ? `Valutazione Docente: (${score}/10)` : `Valutazione IA: (${score}/10)`}
                    </p>
                    <div className="mt-1" dangerouslySetInnerHTML={{ __html: formatMarkdown(entry.detail.feedback) }} />
                  </div>
                ) : (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg text-amber-800 dark:text-amber-200 text-[11px]">
                    <p className="font-bold text-[9px] uppercase text-amber-700 dark:text-amber-300">Valutazione non disponibile (N.V.)</p>
                    <p className="mt-1">
                      La riflessione è stata consegnata ma non è stata corretta dall&apos;IA. Usa &ldquo;Ricalcola Voto&rdquo; oppure clicca &ldquo;Ritocca punteggio&rdquo; qui sopra.
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default SubmissionAnswersSection;
