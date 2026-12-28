import React from "react";
import { BookOpen, FileText, CheckSquare } from "lucide-react";
import { collectExamMultipleChoice, collectQuizOpenEnded } from "../utils";

export interface ExamPreviewQuestionsBodyProps {
  targetData: any;
  targetImagesMap: Record<string, string>;
  scopeTag: string;
  showKeyContent: boolean;
  allowKeyInPrint: boolean;
  renderIntroBlocks: (q: any) => React.ReactNode;
  renderImageBlock: (itemId: unknown, targetImagesMap: Record<string, string>, scopeTag: string) => React.ReactNode;
  renderSpeakButton: (itemId: string, textToRead: string) => React.ReactNode;
  renderMcCard: (
    q: any,
    idx: number,
    prefixLabel: string,
    targetImagesMap: Record<string, string>,
    scopeTag: string
  ) => React.ReactNode;
  renderFibCard: (
    f: any,
    idx: number,
    targetImagesMap: Record<string, string>,
    scopeTag: string,
    scopePrefix?: string
  ) => React.ReactNode;
}

const ExamPreviewQuestionsBody: React.FC<ExamPreviewQuestionsBodyProps> = ({
  targetData,
  targetImagesMap,
  scopeTag,
  showKeyContent,
  allowKeyInPrint,
  renderIntroBlocks,
  renderImageBlock,
  renderSpeakButton,
  renderMcCard,
  renderFibCard,
}) => {
  const targetSections: any[] = Array.isArray(targetData?.sections) ? targetData.sections : [];
  const targetRootMc: any[] = Array.isArray(targetData?.multipleChoice) ? targetData.multipleChoice : [];
  const targetRootOe: any[] = Array.isArray(targetData?.openEnded) ? targetData.openEnded : [];
  const targetRootRq: any[] = Array.isArray(targetData?.reflectionQuestions)
    ? targetData.reflectionQuestions
    : [];
  const targetRootFib: any[] = Array.isArray(targetData?.fillInTheBlank) ? targetData.fillInTheBlank : [];

  const renderOpenCard = (
    q: any,
    idx: number,
    badge: string,
    scopePrefix = "root"
  ) => {
    const speakId = `preview_open_${scopeTag}_${scopePrefix}_${badge}_${q?.id ?? idx}`;
    const choiceOptions: string[] = Array.isArray(q?.choice?.options) ? q.choice.options : [];
    const hasChoice = choiceOptions.length > 0;
    const choiceType = String(q?.choice?.type || "").toUpperCase();
    const isChoiceCheckbox = choiceType === "CHECKBOX";
    const isChoiceDropdown = choiceType === "DROP_DOWN";
    const choiceHasOther = q?.choice?.hasOther === true && !isChoiceDropdown;

    const gridRows: string[] = Array.isArray(q?.grid?.rows) ? q.grid.rows : [];
    const gridCols: string[] = Array.isArray(q?.grid?.columns) ? q.grid.columns : [];
    const hasGrid = !hasChoice && gridRows.length > 0 && gridCols.length > 0;
    const isGridCheckbox = String(q?.grid?.type || "").toUpperCase() === "CHECKBOX";
    const scaleLow = Number(q?.scale?.low);
    const scaleHigh = Number(q?.scale?.high);
    const hasScale =
      !hasChoice &&
      !hasGrid &&
      Boolean(q?.scale) &&
      Number.isInteger(scaleLow) &&
      Number.isInteger(scaleHigh) &&
      scaleHigh >= scaleLow &&
      scaleHigh - scaleLow <= 12;
    const nativeInputType =
      !hasChoice &&
      !hasGrid &&
      !hasScale &&
      (q?.inputType === "date" || q?.inputType === "time" || q?.inputType === "datetime")
        ? (q.inputType as "date" | "time" | "datetime")
        : null;

    return (
      <div key={`${scopeTag}_${q?.id ?? `${badge}_${idx}`}`}>
        {renderIntroBlocks(q)}
        <div className="print-break-avoid p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 space-y-2.5 print:bg-white print:border-slate-300">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug whitespace-pre-line">
                <span className="text-[#4338CA] dark:text-[#818CF8] font-mono mr-1.5">{badge} {idx + 1}.</span>
                {q?.question || "Quesito aperto"}
                {q?.required === true && (
                  <span className="text-rose-700 dark:text-rose-400 font-bold ml-1" title="Domanda obbligatoria">*</span>
                )}
              </p>
              {typeof q?.description === "string" && q.description.trim() && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {q.description}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {renderSpeakButton(speakId, `${String(q?.question || "")}${q?.description ? `. ${q.description}` : ""}`)}
              {q?.weight && Number(q.weight) !== 1 && (
                <span className="px-1.5 py-0.5 rounded bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/30 text-[10px] font-mono shrink-0">
                  Peso ×{q.weight}
                </span>
              )}
            </div>
          </div>
          {renderImageBlock(q?.id, targetImagesMap, scopeTag)}
          {hasChoice ? (
            isChoiceDropdown ? (
              <div className="space-y-1.5">
                <div className="max-w-xs px-3 py-2 rounded-xl bg-white/95 dark:bg-[#131820]/80 border border-slate-300 dark:border-white/15 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
                  <span>Seleziona un&apos;opzione…</span>
                  <span className="text-[10px]">▾</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {choiceOptions.map((opt, oIdx) => (
                    <span
                      key={oIdx}
                      className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#131820]/70 border border-[#DCE2EC] dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      {opt}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {choiceOptions.map((opt, oIdx) => (
                  <div
                    key={oIdx}
                    className="px-3 py-2 rounded-xl bg-white/95 dark:bg-[#131820]/80 border border-slate-200/80 dark:border-white/5 text-xs text-slate-800 dark:text-slate-200 flex items-center gap-2.5"
                  >
                    <span
                      className={`inline-block w-4 h-4 shrink-0 ${
                        isChoiceCheckbox ? "rounded" : "rounded-full"
                      } border-2 border-slate-500 bg-slate-50 dark:bg-[#0C0F14]/70`}
                    />
                    <span className="whitespace-pre-line">{opt}</span>
                  </div>
                ))}
                {choiceHasOther && (
                  <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#131820]/60 border border-dashed border-[#DCE2EC] dark:border-white/10 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
                    <span
                      className={`inline-block w-4 h-4 shrink-0 ${
                        isChoiceCheckbox ? "rounded" : "rounded-full"
                      } border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70`}
                    />
                    <span className="italic">Altro: …</span>
                  </div>
                )}
              </div>
            )
          ) : hasGrid ? (
            <div className="overflow-x-auto rounded-xl border border-[#DCE2EC] dark:border-white/10 bg-white/90 dark:bg-[#131820]/60">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#DCE2EC] dark:border-white/10 bg-slate-50 dark:bg-[#0C0F14]/60">
                    <th className="py-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 min-w-[160px]">
                      Voce
                    </th>
                    {gridCols.map((col, cIdx) => (
                      <th key={cIdx} className="py-2 px-2 text-center text-[11px] font-semibold text-slate-800 dark:text-slate-200 min-w-[78px]">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {gridRows.map((rowLabel, rIdx) => (
                    <tr
                      key={rIdx}
                      className={`border-b border-slate-200/80 dark:border-white/5 last:border-b-0 ${
                        rIdx % 2 === 0 ? "bg-white/[0.015]" : "bg-transparent"
                      }`}
                    >
                      <td className="py-2 px-3 text-xs text-slate-800 dark:text-slate-200 leading-snug">{rowLabel}</td>
                      {gridCols.map((_, cIdx) => (
                        <td key={cIdx} className="py-2 px-2 text-center align-middle">
                          <span
                            className={`inline-block w-4 h-4 ${
                              isGridCheckbox ? "rounded" : "rounded-full"
                            } border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : hasScale ? (
            <div className="p-3 rounded-xl bg-white dark:bg-[#131820]/70 border border-[#DCE2EC] dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              {q.scale?.lowLabel && <span className="text-[11px] text-slate-600 dark:text-slate-400">{q.scale.lowLabel}</span>}
              <div className="flex items-center gap-2 mx-auto flex-wrap">
                {Array.from({ length: scaleHigh - scaleLow + 1 }, (_, i) => scaleLow + i).map((val) => (
                  <span
                    key={val}
                    className="w-8 h-8 rounded-full border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70 text-xs font-mono font-bold text-slate-700 dark:text-slate-300 inline-flex items-center justify-center"
                  >
                    {val}
                  </span>
                ))}
              </div>
              {q.scale?.highLabel && <span className="text-[11px] text-slate-600 dark:text-slate-400">{q.scale.highLabel}</span>}
            </div>
          ) : nativeInputType ? (
            <div className="max-w-xs h-9 rounded-xl bg-white dark:bg-[#131820]/70 border border-[#DCE2EC] dark:border-white/10 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono flex items-center">
              {nativeInputType === "date"
                ? "gg / mm / aaaa"
                : nativeInputType === "time"
                ? "hh : mm"
                : "gg / mm / aaaa  hh : mm"}
            </div>
          ) : (
            <>
              <div className={`print:hidden ${q?.shortAnswer ? "h-9" : "h-14"} rounded-xl bg-white dark:bg-[#131820]/70 border border-dashed border-[#DCE2EC] dark:border-white/10 px-3 py-2 text-[11px] text-slate-500 italic`}>
                {q?.shortAnswer ? "Risposta breve..." : "Area di risposta scritta..."}
              </div>
              <div className="hidden print:block space-y-5 pt-2 pb-1" aria-hidden="true">
                {Array.from({ length: allowKeyInPrint ? 2 : q?.shortAnswer ? 2 : 5 }).map((_, lineIdx) => (
                  <div key={lineIdx} className="border-b border-slate-400 h-2" />
                ))}
              </div>
            </>
          )}
          {showKeyContent && typeof q?.criteria === "string" && q.criteria.trim() && (
            <div
              className={`${
                allowKeyInPrint
                  ? "print:bg-slate-50 print:border-slate-500 print:text-slate-900"
                  : "print:hidden"
              } p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-200 whitespace-pre-line`}
            >
              <span className="font-bold text-amber-700 dark:text-amber-300 print:text-slate-900">
                Criteri di valutazione docente:{" "}
              </span>
              {q.criteria}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {typeof targetData?.description === "string" && targetData.description.trim() && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line print:bg-white print:border-slate-300 print:text-slate-900">
          {targetData.description}
        </div>
      )}

      {targetData?.preserveOrder === true && (targetRootMc.length > 0 || targetRootOe.length > 0) ? (
        <div className="space-y-2.5">
          {[
            ...targetRootMc.map((item, idx) => ({
              type: "mc" as const,
              item,
              order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
              tie: idx,
            })),
            ...targetRootOe.map((item, idx) => ({
              type: "oe" as const,
              item,
              order: Number.isFinite(Number(item?.order)) ? Number(item.order) : targetRootMc.length + idx,
              tie: targetRootMc.length + idx,
            })),
          ]
            .sort((a, b) => a.order - b.order || a.tie - b.tie)
            .map((entry, idx) =>
              entry.type === "mc"
                ? renderMcCard(entry.item, idx, "D", targetImagesMap, scopeTag)
                : renderOpenCard(entry.item, idx, "D")
            )}
        </div>
      ) : (
        <>
          {targetRootMc.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1.5 print:text-slate-900">
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Scelta multipla ({targetRootMc.length})</span>
              </p>
              <div className="space-y-2.5">
                {targetRootMc.map((q, idx) => renderMcCard(q, idx, "D", targetImagesMap, scopeTag))}
              </div>
            </div>
          )}

          {targetRootFib.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 print:text-slate-900">
                Completamento Testo ({targetRootFib.length})
              </p>
              <div className="space-y-2">
                {targetRootFib.map((f, idx) => renderFibCard(f, idx, targetImagesMap, scopeTag))}
              </div>
            </div>
          )}

          {targetRootOe.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4338CA] dark:text-[#A5B4FC] flex items-center gap-1.5 print:text-slate-900">
                <FileText className="w-3.5 h-3.5" />
                <span>Domande Aperte ({targetRootOe.length})</span>
              </p>
              <div className="space-y-2.5">
                {targetRootOe.map((q, idx) => renderOpenCard(q, idx, "Aperta"))}
              </div>
            </div>
          )}
        </>
      )}

      {targetRootRq.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 print:text-slate-900">
            Riflessioni Critiche ({targetRootRq.length})
          </p>
          <div className="space-y-2.5">
            {targetRootRq.map((q, idx) => renderOpenCard(q, idx, "Riflessione"))}
          </div>
        </div>
      )}

      {targetSections.map((sec, sIdx) => {
        const secMc: any[] = Array.isArray(sec?.multipleChoice) ? sec.multipleChoice : [];
        const secFib: any[] = Array.isArray(sec?.fillInTheBlank) ? sec.fillInTheBlank : [];
        const secOe: any[] = Array.isArray(sec?.openEnded) ? sec.openEnded : [];
        const secRq: any[] = Array.isArray(sec?.reflectionQuestions) ? sec.reflectionQuestions : [];
        const secGlossary: any[] = Array.isArray(sec?.glossary) ? sec.glossary : [];
        const secChecklist: string[] = Array.isArray(sec?.checklist) ? sec.checklist : [];
        const useOrderedSec = targetData?.preserveOrder === true && (secMc.length > 0 || secOe.length > 0);
        const orderedSecItems = useOrderedSec
          ? [
              ...secMc.map((item, idx) => ({
                type: "mc" as const,
                item,
                order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
                tie: idx,
              })),
              ...secOe.map((item, idx) => ({
                type: "oe" as const,
                item,
                order: Number.isFinite(Number(item?.order)) ? Number(item.order) : secMc.length + idx,
                tie: secMc.length + idx,
              })),
            ].sort((a, b) => a.order - b.order || a.tie - b.tie)
          : [];

        return (
          <div
            key={`${scopeTag}_sec_${sIdx}`}
            className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 space-y-3.5 print:bg-white print:border-slate-300"
          >
            <div className="border-b border-[#DCE2EC] dark:border-white/10 pb-2 print:border-slate-300">
              <span className="text-[10px] font-mono uppercase tracking-wider text-blue-700 dark:text-blue-400 print:text-slate-700">
                Sezione {sIdx + 1} di {targetSections.length}
              </span>
              <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white whitespace-pre-line">
                {sec?.title || `Modulo ${sIdx + 1}`}
              </h4>
              {typeof sec?.description === "string" && sec.description.trim() && (
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line mt-1.5 print:text-slate-800">
                  {sec.description}
                </p>
              )}
            </div>

            {typeof sec?.sintesi === "string" && sec.sintesi.trim() && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#131820]/70 border border-slate-200/80 dark:border-white/5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex items-start justify-between gap-2.5 print:border-slate-300 print:text-slate-900">
                <div className="flex gap-2 min-w-0">
                  <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5 print:hidden" />
                  <p className="whitespace-pre-line">{sec.sintesi}</p>
                </div>
                {renderSpeakButton(
                  `preview_sintesi_${scopeTag}_${sIdx}`,
                  `${sec?.title ? `${sec.title}. ` : ""}${sec.sintesi}`
                )}
              </div>
            )}

            {secFib.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                  Completamento ({secFib.length})
                </p>
                {secFib.map((f, fIdx) => renderFibCard(f, fIdx, targetImagesMap, scopeTag, `s${sIdx}`))}
              </div>
            )}

            {useOrderedSec ? (
              <div className="space-y-2.5">
                {orderedSecItems.map((entry, idx) =>
                  entry.type === "mc"
                    ? renderMcCard(entry.item, idx, `S${sIdx + 1}.`, targetImagesMap, scopeTag)
                    : renderOpenCard(entry.item, idx, `S${sIdx + 1}.`, `s${sIdx}`)
                )}
              </div>
            ) : (
              <>
                {secMc.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                      Scelta Multipla ({secMc.length})
                    </p>
                    {secMc.map((q, mIdx) => renderMcCard(q, mIdx, `S${sIdx + 1}.`, targetImagesMap, scopeTag))}
                  </div>
                )}

                {secOe.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                      Domande Aperte ({secOe.length})
                    </p>
                    {secOe.map((q, oIdx) => renderOpenCard(q, oIdx, "Aperta", `s${sIdx}`))}
                  </div>
                )}
              </>
            )}

            {secRq.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                  Riflessioni Critiche ({secRq.length})
                </p>
                {secRq.map((q, rIdx) => renderOpenCard(q, rIdx, "Riflessione", `s${sIdx}`))}
              </div>
            )}

            {secGlossary.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#818CF8]/25 space-y-1.5 print:bg-white print:border-slate-300">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#4338CA] dark:text-[#A5B4FC] print:text-slate-900">
                  Glossario ({secGlossary.length} termini)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  {secGlossary.map((g, gIdx) => (
                    <div key={gIdx} className="text-slate-700 dark:text-slate-300 print:text-slate-900">
                      <b className="text-slate-900 dark:text-white">{g?.term}:</b> {g?.definition}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {secChecklist.length > 0 && (
              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-500/20 space-y-1 print:bg-white print:border-slate-300">
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1 print:text-slate-900">
                  <CheckSquare className="w-3 h-3" />
                  Checklist di autovalutazione
                </p>
                <ul className="list-disc pl-4 text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5 print:text-slate-900">
                  {secChecklist.map((c, cIdx) => (
                    <li key={cIdx}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}

      {collectExamMultipleChoice(targetData).length === 0 &&
        collectQuizOpenEnded(targetData).length === 0 &&
        targetSections.length === 0 &&
        targetRootFib.length === 0 &&
        targetRootRq.length === 0 && (
          <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400 italic">
            Nessun quesito rilevato nella struttura JSON caricata.
          </div>
        )}
    </>
  );
};

export default ExamPreviewQuestionsBody;
