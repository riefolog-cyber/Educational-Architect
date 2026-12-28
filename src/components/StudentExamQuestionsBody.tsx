import React from "react";
import { BookOpen, CheckCircle, CheckSquare, FileText } from "lucide-react";
import { QuestionFigure } from "./QuestionFigure";
import {
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  extractFibExpected,
  getFibSentenceParts,
} from "../utils";
import {
  formatChoiceAnswerText,
  formatGridAnswerText,
  parseChoiceAnswerText,
  parseGridAnswerText,
  type ExamChoiceType,
} from "../utils/googleFormsLink";
import type { Answers } from "../types";

function QuestionMeta({ q, tone }: { q: any; tone?: "amber" | "teal" }) {
  if (!q) return null;
  const weight = Number(q?.weight);
  const criteria = typeof q?.criteria === "string" ? q.criteria.trim() : "";
  if (!(weight > 1) && !criteria) return null;
  const color = tone === "teal" ? "text-blue-700 dark:text-blue-400" : "text-amber-700 dark:text-amber-400";
  return (
    <span className="block mt-1 text-xs text-slate-600 dark:text-slate-400">
      {weight > 1 && (
        <span className={`font-semibold ${color} inline-flex items-center gap-1.5`}>
          <span>★ Domanda fondamentale</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>peso {weight}</span>
        </span>
      )}
      {weight > 1 && criteria && (
        <span aria-hidden="true" className="text-slate-600 mx-1.5">·</span>
      )}
      {criteria && (
        <span className="italic text-slate-600 dark:text-slate-400">Criteri: {criteria}</span>
      )}
    </span>
  );
}

export interface StudentExamQuestionsBodyProps {
  examType: "quiz" | "workbook";
  examData: any;
  answers: Answers;
  checkedChecklist: Record<string, boolean>;
  onToggleChecklistItem: (itemKey: string, nextChecked: boolean) => void;
  onSelectMC: (qId: string, optIndex: number) => void;
  onInputOE: (qId: string, val: string) => void;
  onInputFib: (fibId: string, val: string) => void;
  onInputRq: (rqId: string, val: string) => void;
  renderSpeakButton: (text: string, id: string) => React.ReactNode;
  renderFlagButton: (anchorId: string, questionLabel: string) => React.ReactNode;
}

export const StudentExamQuestionsBody: React.FC<StudentExamQuestionsBodyProps> = ({
  examType,
  examData,
  answers,
  checkedChecklist,
  onToggleChecklistItem,
  onSelectMC,
  onInputOE,
  onInputFib,
  onInputRq,
  renderSpeakButton,
  renderFlagButton,
}) => {
  if (examType === "quiz") {
    const quizMcList = collectExamMultipleChoice(examData);
    const quizOeList = collectQuizOpenEnded(examData);
    const quizRqList = Array.isArray(examData?.reflectionQuestions) ? examData.reflectionQuestions : [];
    const quizSections = Array.isArray(examData?.sections) ? examData.sections : [];
    const useStructuredQuiz = quizSections.length > 0 || examData?.preserveOrder === true;

    const renderQuizIntroBlocks = (q: any, keyPrefix: string) => {
      const blocks = Array.isArray(q?.introBlocks) ? q.introBlocks : [];
      if (blocks.length === 0) return null;
      return (
        <div className="space-y-2.5 mb-3">
          {blocks.map((blk: any, bIdx: number) => (
            <div
              key={`${keyPrefix}_blk_${bIdx}`}
              className="p-4 rounded-2xl bg-sky-500/8 border border-sky-500/20 space-y-1.5 text-left"
            >
              {typeof blk?.title === "string" && blk.title.trim() && (
                <p className="text-sm font-bold text-sky-800 dark:text-sky-200 whitespace-pre-line">
                  {blk.title}
                </p>
              )}
              {typeof blk?.body === "string" && blk.body.trim() && (
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {blk.body}
                  {renderSpeakButton(
                    `${blk?.title ? `${blk.title}. ` : ""}${blk.body}`,
                    `${keyPrefix}_blk_${bIdx}`
                  )}
                </p>
              )}
            </div>
          ))}
        </div>
      );
    };

    const renderQuizMcItem = (q: any, qIdx: number, displayNum: number) => {
      const userSel = answers.mc[q.id];
      const itemKey = q.id || qIdx;
      const isDropdownMc = String(q?.choiceType || "").toUpperCase() === "DROP_DOWN";
      return (
        <div key={`mc_${itemKey}`}>
          {renderQuizIntroBlocks(q, `mc_${itemKey}`)}
          <div id={`q_mc_${itemKey}`} className="p-5 bg-slate-50/70 dark:bg-[#0C0F14]/30 border border-slate-200/80 dark:border-white/5 rounded-2xl space-y-4 transition-all">
            <div className="space-y-2">
              <p className="font-medium text-slate-800 dark:text-slate-200 whitespace-pre-line">
                <span className="text-blue-700 dark:text-blue-400 font-bold mr-2">{displayNum}.</span>
                {q.question}
                {q.required === true && (
                  <span className="text-rose-700 dark:text-rose-400 font-bold ml-1" title="Domanda obbligatoria" aria-label="Obbligatoria">*</span>
                )}
                {renderSpeakButton(
                  `${q.question}. ${q.description ? `${q.description}. ` : ""}${(q.options || []).map((o: string, i: number) => `Opzione ${i + 1}: ${o}`).join(". ")}`,
                  `quiz_mc_${itemKey}`
                )}
                {renderFlagButton(`q_mc_${itemKey}`, `quesito ${displayNum}`)}
                <QuestionMeta q={q} />
              </p>
              {typeof q.description === "string" && q.description.trim() && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                  {q.description}
                </p>
              )}
            </div>
            <QuestionFigure src={examData?.images?.[q.id]} />
            {isDropdownMc ? (
              <div className="pl-2 max-w-md">
                <select
                  aria-label={`Seleziona risposta per la domanda ${qIdx + 1}`}
                  value={typeof userSel === "number" && userSel >= 0 ? String(userSel) : ""}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw !== "") onSelectMC(q.id, Number(raw));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/95 dark:bg-[#131820]/80 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-400 transition-colors cursor-pointer"
                >
                  <option value="">Seleziona un&apos;opzione…</option>
                  {(q.options || []).map((opt: string, optIdx: number) => (
                    <option key={optIdx} value={String(optIdx)}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 pl-2">
                {(q.options || []).map((opt: string, optIdx: number) => (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => onSelectMC(q.id, optIdx)}
                    className={`p-3.5 rounded-xl border text-left text-sm transition-all flex items-center justify-between gap-3 group cursor-pointer ${
                      userSel === optIdx
                        ? "bg-blue-500/10 border-blue-500 text-slate-900 dark:text-white font-medium"
                        : "bg-white/90 dark:bg-[#131820]/60 border-slate-200/80 dark:border-white/5 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-white/20 hover:text-slate-800 dark:hover:text-slate-300"
                    }`}
                  >
                    <span className="whitespace-pre-line">{opt}</span>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        userSel === optIdx
                          ? "border-blue-400 bg-blue-400/20 text-blue-700 dark:text-blue-400"
                          : "border-slate-300 dark:border-slate-700 group-hover:border-slate-500"
                      }`}
                    >
                      {userSel === optIdx && <div className="w-1.5 h-1.5 bg-blue-400 rounded-full" />}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    };

    const renderQuizOeItem = (q: any, qIdx: number, displayNum: number) => {
      const savedValue = answers.oe[q.id] || "";
      const wordCount = savedValue.trim() ? savedValue.trim().split(/\s+/).length : 0;
      const itemKey = q.id || qIdx;
      const isShort = q?.shortAnswer === true;
      const choiceOptions: string[] = Array.isArray(q?.choice?.options) ? q.choice.options : [];
      const hasChoice = choiceOptions.length > 0;
      const choiceType: ExamChoiceType =
        String(q?.choice?.type || "").toUpperCase() === "CHECKBOX"
          ? "CHECKBOX"
          : String(q?.choice?.type || "").toUpperCase() === "DROP_DOWN"
          ? "DROP_DOWN"
          : "RADIO";
      const choiceHasOther = q?.choice?.hasOther === true && choiceType !== "DROP_DOWN";
      const choiceState = hasChoice
        ? parseChoiceAnswerText(savedValue, choiceOptions, choiceType, choiceHasOther)
        : { selected: [], otherSelected: false, otherText: "" };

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
        !hasChoice && !hasGrid && !hasScale && (q?.inputType === "date" || q?.inputType === "time" || q?.inputType === "datetime")
          ? (q.inputType as "date" | "time" | "datetime")
          : null;

      const gridSelections = hasGrid ? parseGridAnswerText(savedValue, gridRows, gridCols) : {};
      const answeredGridRows = hasGrid ? Object.keys(gridSelections).length : 0;

      const handleGridToggle = (rIdx: number, cIdx: number) => {
        const next: Record<number, number[]> = { ...gridSelections };
        const prevCols = Array.isArray(next[rIdx]) ? next[rIdx] : [];
        if (isGridCheckbox) {
          if (prevCols.includes(cIdx)) {
            const filtered = prevCols.filter((c) => c !== cIdx);
            if (filtered.length > 0) next[rIdx] = filtered;
            else delete next[rIdx];
          } else {
            next[rIdx] = [...prevCols, cIdx].sort((a, b) => a - b);
          }
        } else {
          next[rIdx] = [cIdx];
        }
        onInputOE(q.id, formatGridAnswerText(next, gridRows, gridCols));
      };

      const handleChoiceOptionClick = (optLabel: string) => {
        if (choiceType === "CHECKBOX") {
          const already = choiceState.selected.includes(optLabel);
          const nextSelected = already
            ? choiceState.selected.filter((item) => item !== optLabel)
            : [...choiceState.selected, optLabel];
          onInputOE(
            q.id,
            formatChoiceAnswerText({ ...choiceState, selected: nextSelected }, "CHECKBOX")
          );
        } else {
          onInputOE(
            q.id,
            formatChoiceAnswerText({ selected: [optLabel], otherSelected: false, otherText: "" }, choiceType)
          );
        }
      };

      const handleChoiceOtherToggle = () => {
        if (choiceType === "CHECKBOX") {
          const nextOther = !choiceState.otherSelected;
          onInputOE(
            q.id,
            formatChoiceAnswerText(
              {
                ...choiceState,
                otherSelected: nextOther,
                otherText: nextOther ? choiceState.otherText : "",
              },
              "CHECKBOX"
            )
          );
        } else {
          onInputOE(
            q.id,
            formatChoiceAnswerText(
              { selected: [], otherSelected: true, otherText: choiceState.otherText },
              "RADIO"
            )
          );
        }
      };

      const handleChoiceOtherTextChange = (textVal: string) => {
        onInputOE(
          q.id,
          formatChoiceAnswerText(
            choiceType === "CHECKBOX"
              ? { ...choiceState, otherSelected: true, otherText: textVal }
              : { selected: [], otherSelected: true, otherText: textVal },
            choiceType
          )
        );
      };

      const oeSpeechText = hasChoice
        ? `${String(q.question || "")}. ${q.description ? `${q.description}. ` : ""}${choiceOptions.map((o: string, i: number) => `Opzione ${i + 1}: ${o}`).join(". ")}`
        : `${String(q.question || "")}${q.description ? `. ${q.description}` : ""}`;

      return (
        <div key={`oe_${itemKey}`}>
          {renderQuizIntroBlocks(q, `oe_${itemKey}`)}
          <div id={`q_oe_${itemKey}`} className="p-5 bg-slate-50/70 dark:bg-[#0C0F14]/30 border border-slate-200/80 dark:border-white/5 rounded-2xl space-y-4 transition-all">
            <div className="space-y-2">
              <p className="font-medium text-slate-800 dark:text-slate-200 whitespace-pre-line">
                <span className="text-blue-700 dark:text-blue-400 font-bold mr-2">{displayNum}.</span>
                {q.question}
                {q.required === true && (
                  <span className="text-rose-700 dark:text-rose-400 font-bold ml-1" title="Domanda obbligatoria" aria-label="Obbligatoria">*</span>
                )}
                {renderSpeakButton(oeSpeechText, `quiz_oe_${itemKey}`)}
                {renderFlagButton(`q_oe_${itemKey}`, `quesito ${displayNum}`)}
                <QuestionMeta q={q} />
              </p>
              {typeof q.description === "string" && q.description.trim() && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                  {q.description}
                </p>
              )}
            </div>
            <QuestionFigure src={examData?.images?.[q.id]} />

            {hasChoice ? (
              choiceType === "DROP_DOWN" ? (
                <div className="pl-2 max-w-md">
                  <select
                    aria-label={`Seleziona opzione per il quesito ${qIdx + 1}`}
                    value={choiceState.selected[0] || ""}
                    onChange={(e) => onInputOE(q.id, e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/95 dark:bg-[#131820]/80 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-400 transition-colors cursor-pointer"
                  >
                    <option value="">Seleziona un&apos;opzione…</option>
                    {choiceOptions.map((opt, optIdx) => (
                      <option key={optIdx} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2.5 pl-1">
                  {choiceOptions.map((opt, optIdx) => {
                    const isSelected = choiceState.selected.includes(opt);
                    const isCheckbox = choiceType === "CHECKBOX";
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        role={isCheckbox ? "checkbox" : "radio"}
                        aria-checked={isSelected}
                        onClick={() => handleChoiceOptionClick(opt)}
                        className={`w-full p-3.5 rounded-xl border text-left text-sm transition-all flex items-center gap-3 group cursor-pointer ${
                          isSelected
                            ? "bg-blue-500/12 border-blue-400/70 text-slate-900 dark:text-white font-medium"
                            : "bg-white/90 dark:bg-[#131820]/60 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/25 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <span
                          className={`w-5 h-5 ${
                            isCheckbox ? "rounded-md" : "rounded-full"
                          } border-2 flex items-center justify-center shrink-0 transition-all ${
                            isSelected
                              ? "border-blue-400 bg-blue-500/20"
                              : "border-slate-300 dark:border-slate-600 group-hover:border-slate-400"
                          }`}
                        >
                          {isSelected &&
                            (isCheckbox ? (
                              <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 leading-none">✓</span>
                            ) : (
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-400" />
                            ))}
                        </span>
                        <span className="whitespace-pre-line flex-1">{opt}</span>
                      </button>
                    );
                  })}

                  {choiceHasOther && (
                    <div
                      className={`p-3 rounded-xl border transition-all flex flex-wrap items-center gap-3 ${
                        choiceState.otherSelected
                          ? "bg-blue-500/12 border-blue-400/70"
                          : "bg-white/90 dark:bg-[#131820]/60 border-[#DCE2EC] dark:border-white/10"
                      }`}
                    >
                      <button
                        type="button"
                        role={choiceType === "CHECKBOX" ? "checkbox" : "radio"}
                        aria-checked={choiceState.otherSelected}
                        onClick={handleChoiceOtherToggle}
                        className="inline-flex items-center gap-3 text-sm text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <span
                          className={`w-5 h-5 ${
                            choiceType === "CHECKBOX" ? "rounded-md" : "rounded-full"
                          } border-2 flex items-center justify-center shrink-0 ${
                            choiceState.otherSelected
                              ? "border-blue-400 bg-blue-500/20"
                              : "border-slate-300 dark:border-slate-600"
                          }`}
                        >
                          {choiceState.otherSelected &&
                            (choiceType === "CHECKBOX" ? (
                              <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 leading-none">✓</span>
                            ) : (
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-400" />
                            ))}
                        </span>
                        <span>Altro:</span>
                      </button>
                      <input
                        type="text"
                        aria-label={`Specifica risposta Altro per il quesito ${displayNum}`}
                        value={choiceState.otherText}
                        onFocus={() => {
                          if (!choiceState.otherSelected) handleChoiceOtherToggle();
                        }}
                        onChange={(e) => handleChoiceOtherTextChange(e.target.value)}
                        placeholder="Specifica la tua risposta..."
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none focus:border-blue-400"
                      />
                    </div>
                  )}
                </div>
              )
            ) : hasGrid ? (
              <div className="space-y-2.5">
                <div className="overflow-x-auto rounded-2xl border border-[#DCE2EC] dark:border-white/10 bg-[#F7F8FA]/70 dark:bg-[#0C0F14]/60">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#DCE2EC] dark:border-white/10 bg-white dark:bg-[#131820]/70">
                        <th
                          scope="col"
                          className="py-3 px-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 min-w-[200px] sm:min-w-[260px]"
                        >
                          Voce
                        </th>
                        {gridCols.map((col, cIdx) => (
                          <th
                            key={cIdx}
                            scope="col"
                            className="py-3 px-2.5 text-center text-xs font-semibold text-slate-800 dark:text-slate-200 min-w-[92px] align-bottom"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {gridRows.map((rowLabel, rIdx) => {
                        const rowSelected = gridSelections[rIdx] || [];
                        return (
                          <tr
                            key={rIdx}
                            className={`border-b border-slate-200/80 dark:border-white/5 last:border-b-0 transition-colors ${
                              rIdx % 2 === 0 ? "bg-white/[0.015]" : "bg-transparent"
                            } hover:bg-blue-500/[0.04]`}
                          >
                            <th
                              scope="row"
                              className="py-3 px-3.5 text-xs sm:text-sm font-normal text-slate-800 dark:text-slate-200 leading-snug"
                            >
                              {rowLabel}
                            </th>
                            {gridCols.map((colLabel, cIdx) => {
                              const checked = rowSelected.includes(cIdx);
                              return (
                                <td key={cIdx} className="py-2.5 px-2 text-center align-middle">
                                  <button
                                    type="button"
                                    role={isGridCheckbox ? "checkbox" : "radio"}
                                    aria-checked={checked}
                                    aria-label={`${rowLabel} — ${colLabel}`}
                                    onClick={() => handleGridToggle(rIdx, cIdx)}
                                    className="inline-flex items-center justify-center w-9 h-9 rounded-xl hover:bg-slate-900/[0.04] dark:hover:bg-white/5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                                  >
                                    <span
                                      className={`w-5 h-5 ${
                                        isGridCheckbox ? "rounded-md" : "rounded-full"
                                      } border-2 flex items-center justify-center transition-all ${
                                        checked
                                          ? "border-blue-400 bg-blue-500/20 shadow-[0_0_10px_rgba(45,212,191,0.28)]"
                                          : "border-slate-300 dark:border-slate-600 bg-white dark:bg-[#131820]/70 hover:border-slate-400"
                                      }`}
                                    >
                                      {checked &&
                                        (isGridCheckbox ? (
                                          <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 leading-none">✓</span>
                                        ) : (
                                          <span className="w-2.5 h-2.5 rounded-full bg-blue-400" />
                                        ))}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
                  <span
                    className={
                      answeredGridRows >= gridRows.length
                        ? "text-blue-700 dark:text-blue-400 font-semibold"
                        : "text-amber-700 dark:text-amber-300/90 font-medium"
                    }
                  >
                    {answeredGridRows} / {gridRows.length} righe compilate
                    {answeredGridRows >= gridRows.length ? " ✓" : ""}
                  </span>
                  {answeredGridRows > 0 && (
                    <button
                      type="button"
                      onClick={() => onInputOE(q.id, "")}
                      className="text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 underline cursor-pointer"
                    >
                      Azzera griglia
                    </button>
                  )}
                </div>
              </div>
            ) : hasScale ? (
              <div className="p-4 rounded-2xl bg-[#F7F8FA]/70 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {q.scale?.lowLabel && (
                    <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">{q.scale.lowLabel}</span>
                  )}
                  <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap mx-auto">
                    {Array.from({ length: scaleHigh - scaleLow + 1 }, (_, i) => scaleLow + i).map((val) => {
                      const selected = savedValue.trim() === String(val);
                      return (
                        <button
                          key={val}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => onInputOE(q.id, String(val))}
                          className={`w-10 h-10 rounded-full border-2 font-mono font-bold text-sm transition-all cursor-pointer flex items-center justify-center ${
                            selected
                              ? "border-blue-400 bg-blue-500/20 text-slate-900 dark:text-white shadow-[0_0_12px_rgba(45,212,191,0.3)]"
                              : "border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131820]/70 text-slate-700 dark:text-slate-300 hover:border-slate-500 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                  {q.scale?.highLabel && (
                    <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">{q.scale.highLabel}</span>
                  )}
                </div>
              </div>
            ) : nativeInputType ? (
              <div className="pl-1 max-w-xs">
                <input
                  type={nativeInputType === "datetime" ? "datetime-local" : nativeInputType}
                  aria-label={`Risposta al quesito ${displayNum}`}
                  value={savedValue}
                  onChange={(e) => onInputOE(q.id, e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-300 dark:border-white/15 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
            ) : isShort ? (
              <div className="pl-1 max-w-xl">
                <input
                  type="text"
                  aria-label={`Risposta breve al quesito ${displayNum}`}
                  value={savedValue}
                  onChange={(e) => onInputOE(q.id, e.target.value)}
                  placeholder="La tua risposta"
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors text-sm select-text"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <textarea
                  aria-label={`Risposta aperta alla domanda ${qIdx + 1}`}
                  value={savedValue}
                  onChange={(e) => onInputOE(q.id, e.target.value)}
                  placeholder="Scrivi qui i dettagli..."
                  className="w-full min-h-[140px] p-4 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-2xl text-slate-900 dark:text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors text-sm leading-relaxed select-text"
                />
                <div className="flex justify-between items-center text-xs text-slate-500 px-1">
                  <span>Severità brevità attiva</span>
                  <span className={wordCount >= 15 ? "text-blue-700 dark:text-blue-400 font-medium" : "text-slate-500"}>
                    {wordCount} parole {wordCount < 15 && "(minimo consigliato: 15-20 per la sufficienza)"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      );
    };

    const sortBucketEntries = (mcList: any[], oeList: any[]) =>
      [
        ...mcList.map((q: any, idx: number) => ({
          type: "mc" as const,
          q,
          idx,
          order: Number.isFinite(Number(q?.order)) ? Number(q.order) : idx,
          tie: idx,
        })),
        ...oeList.map((q: any, idx: number) => ({
          type: "oe" as const,
          q,
          idx,
          order: Number.isFinite(Number(q?.order)) ? Number(q.order) : mcList.length + idx,
          tie: mcList.length + idx,
        })),
      ].sort((a, b) => a.order - b.order || a.tie - b.tie);

    let runningNum = 0;

    return (
      <div className="space-y-8">
        {useStructuredQuiz ? (
          quizSections.length > 0 ? (
            <div className="space-y-8 text-left">
              {(() => {
                const rootMc = Array.isArray(examData?.multipleChoice) ? examData.multipleChoice : [];
                const rootOe = Array.isArray(examData?.openEnded) ? examData.openEnded : [];
                if (rootMc.length === 0 && rootOe.length === 0) return null;
                const entries = sortBucketEntries(rootMc, rootOe);
                return (
                  <div className="space-y-6">
                    {entries.map((entry) => {
                      runningNum += 1;
                      return entry.type === "mc"
                        ? renderQuizMcItem(entry.q, entry.idx, runningNum)
                        : renderQuizOeItem(entry.q, entry.idx, runningNum);
                    })}
                  </div>
                );
              })()}

              {quizSections.map((sec: any, sIdx: number) => {
                const secMc = Array.isArray(sec?.multipleChoice) ? sec.multipleChoice : [];
                const secOe = Array.isArray(sec?.openEnded) ? sec.openEnded : [];
                const entries = sortBucketEntries(secMc, secOe);
                if (entries.length === 0 && !sec?.title && !sec?.description) return null;
                return (
                  <div key={`quiz_sec_${sIdx}`} className="p-5 bg-[#F7F8FA]/65 dark:bg-[#0C0F14]/45 border border-[#DCE2EC] dark:border-white/10 rounded-2xl space-y-5">
                    <div className="border-b border-[#DCE2EC] dark:border-white/10 pb-3 space-y-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-blue-700 dark:text-blue-400">
                        Sezione {sIdx + 1} di {quizSections.length}
                      </span>
                      {sec?.title && (
                        <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white whitespace-pre-line">
                          {sec.title}
                        </h3>
                      )}
                      {typeof sec?.description === "string" && sec.description.trim() && (
                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {sec.description}
                          {renderSpeakButton(
                            `${sec?.title ? `${sec.title}. ` : ""}${sec.description}`,
                            `quiz_sec_desc_${sIdx}`
                          )}
                        </p>
                      )}
                    </div>
                    <div className="space-y-5">
                      {entries.map((entry) => {
                        runningNum += 1;
                        return entry.type === "mc"
                          ? renderQuizMcItem(entry.q, entry.idx, runningNum)
                          : renderQuizOeItem(entry.q, entry.idx, runningNum);
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-6 text-left">
              {sortBucketEntries(
                Array.isArray(examData?.multipleChoice) ? examData.multipleChoice : [],
                Array.isArray(examData?.openEnded) ? examData.openEnded : []
              ).map((entry) => {
                runningNum += 1;
                return entry.type === "mc"
                  ? renderQuizMcItem(entry.q, entry.idx, runningNum)
                  : renderQuizOeItem(entry.q, entry.idx, runningNum);
              })}
            </div>
          )
        ) : (
          <>
            {quizMcList.length > 0 && (
              <div className="space-y-6">
                <h3 className="text-xs font-bold tracking-widest text-slate-600 dark:text-slate-400 uppercase bg-slate-900/[0.03] dark:bg-white/5 px-4 py-2 rounded-xl inline-block border border-slate-200/80 dark:border-white/5">
                  SEZIONE A: Scelta Multipla
                </h3>
                <div className="space-y-6 text-left">
                  {quizMcList.map((q: any, qIdx: number) => renderQuizMcItem(q, qIdx, qIdx + 1))}
                </div>
              </div>
            )}

            {quizOeList.length > 0 && (
              <div className="space-y-6 pt-4 border-t border-slate-200/80 dark:border-white/5">
                <h3 className="text-xs font-bold tracking-widest text-slate-600 dark:text-slate-400 uppercase bg-slate-900/[0.03] dark:bg-white/5 px-4 py-2 rounded-xl inline-block border border-slate-200/80 dark:border-white/5">
                  SEZIONE B: Domande Aperte
                </h3>
                <div className="space-y-6 text-left">
                  {quizOeList.map((q: any, qIdx: number) =>
                    renderQuizOeItem(q, qIdx, quizMcList.length + qIdx + 1)
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {quizRqList.length > 0 && (
          <div className="space-y-6 pt-4 border-t border-slate-200/80 dark:border-white/5">
            <h3 className="text-xs font-bold tracking-widest text-blue-700 dark:text-blue-400 uppercase bg-blue-500/10 px-4 py-2 rounded-xl inline-block border border-blue-500/20">
              SEZIONE C: Domande di Riflessione Critica
            </h3>
            <div className="space-y-6 text-left">
              {quizRqList.map((q: any, qIdx: number) => {
                const savedValue = answers.oe[q.id] || answers.wbRq[q.id] || "";
                const wordCount = savedValue.trim() ? savedValue.trim().split(/\s+/).length : 0;
                return (
                  <div key={q.id || qIdx} id={`q_rq_${q.id || qIdx}`} className="space-y-3 transition-all rounded-2xl p-2 -m-2">
                    <p className="font-medium text-slate-800 dark:text-slate-200 whitespace-pre-line">
                      <span className="text-blue-700 dark:text-blue-400 font-bold mr-2">
                        {quizMcList.length + quizOeList.length + qIdx + 1}.
                      </span>
                      {q.question}
                      {renderSpeakButton(String(q.question || ""), `quiz_rq_${q.id || qIdx}`)}
                      {renderFlagButton(`q_rq_${q.id || qIdx}`, `domanda di riflessione ${qIdx + 1}`)}
                      <QuestionMeta q={q} tone="teal" />
                    </p>
                    <div className="space-y-1.5">
                      <textarea
                        aria-label={`Risposta alla domanda di riflessione ${qIdx + 1}`}
                        value={savedValue}
                        onChange={(e) => {
                          onInputOE(q.id, e.target.value);
                          onInputRq(q.id, e.target.value);
                        }}
                        placeholder="Scrivi qui la tua riflessione personale..."
                        className="w-full min-h-[140px] p-4 bg-slate-50 dark:bg-[#0C0F14]/60 border border-blue-500/20 rounded-2xl text-slate-900 dark:text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors text-sm leading-relaxed select-text"
                      />
                      <div className="flex justify-between items-center text-xs text-slate-500 px-1">
                        <span>Riflessione critica personale</span>
                        <span className={wordCount >= 15 ? "text-blue-700 dark:text-blue-400 font-medium" : "text-slate-500"}>
                          {wordCount} parole
                        </span>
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
  }

  // WORKBOOK Workspace layout
  return (
    <div className="space-y-8 text-left">
      {examData?.multipleChoice && examData.multipleChoice.length > 0 && (
        <div className="p-5 bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl space-y-4">
          <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400 flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            <span>Quesiti a scelta multipla generali</span>
          </h3>
          <div className="space-y-4">
            {examData.multipleChoice.map((q: any, qIdx: number) => {
              const userSel = answers.mc[q.id];
              return (
                <div key={q.id} id={`wb_root_mc_${q.id || qIdx}`} className="p-4 bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-3 transition-all">
                  <p className="font-medium text-slate-800 dark:text-slate-200 text-sm">
                    <span className="text-blue-700 dark:text-blue-400 font-bold mr-2">{qIdx + 1}.</span>
                    {q.question}
                    {renderSpeakButton(
                      `${q.question}. ${(q.options || []).map((o: string, i: number) => `Opzione ${i + 1}: ${o}`).join(". ")}`,
                      `wb_root_mc_${q.id || qIdx}`
                    )}
                    {renderFlagButton(`wb_root_mc_${q.id || qIdx}`, `quesito ${qIdx + 1}`)}
                    <QuestionMeta q={q} tone="teal" />
                  </p>
                  <QuestionFigure src={examData?.images?.[q.id]} />
                  <div className="grid grid-cols-1 gap-2 pl-2">
                    {q.options.map((opt: string, optIdx: number) => (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => onSelectMC(q.id, optIdx)}
                        className={`p-3 rounded-xl border text-left text-xs transition-all flex items-center justify-between group ${
                          userSel === optIdx
                            ? "bg-blue-500/15 border-blue-500 text-slate-900 dark:text-white font-medium shadow-sm"
                            : "bg-white/90 dark:bg-[#131820]/60 border-slate-200/80 dark:border-white/5 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <span>{opt}</span>
                        <div
                          className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                            userSel === optIdx
                              ? "border-blue-400 bg-blue-400/20 text-blue-700 dark:text-blue-400"
                              : "border-slate-300 dark:border-slate-700 group-hover:border-slate-500"
                          }`}
                        >
                          {userSel === optIdx && <div className="w-1.5 h-1.5 bg-blue-400 rounded-full" />}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {examData?.fillInTheBlank && examData.fillInTheBlank.length > 0 && (
        <div className="p-5 bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl space-y-4">
          <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400 flex items-center gap-2">
            <FileText className="w-4 h-4" />
            <span>Completamento testo</span>
          </h3>
          <div className="space-y-3.5">
            {examData.fillInTheBlank.map((fib: any, fIdx: number) => {
              const userText = answers.wbFib[fib.id] || "";
              const { before, after } = getFibSentenceParts(fib.sentence, extractFibExpected(fib));
              return (
                <div key={fib.id || fIdx} id={`wb_root_fib_${fib.id || fIdx}`} className="p-3 bg-slate-50/90 dark:bg-[#0C0F14]/50 border border-slate-200/80 dark:border-white/5 rounded-xl leading-relaxed text-sm text-slate-700 dark:text-slate-300 transition-all">
                  <span>{before}</span>
                  <input
                    type="text"
                    aria-label={`Completamento frase ${fIdx + 1}`}
                    value={userText}
                    onChange={(e) => onInputFib(fib.id, e.target.value)}
                    placeholder="..."
                    className="mx-1.5 px-2.5 py-0.5 text-center bg-white dark:bg-[#131820] border-b-2 border-blue-500 text-blue-700 dark:text-blue-300 font-bold focus:outline-none focus:border-blue-300 w-36 text-sm select-text"
                  />
                  <span>{after}</span>
                  {renderSpeakButton(
                    `${before} spazio da completare ${after}`,
                    `wb_root_fib_${fib.id || fIdx}`
                  )}
                  {renderFlagButton(`wb_root_fib_${fib.id || fIdx}`, `completamento ${fIdx + 1}`)}
                  <QuestionMeta q={fib} tone="teal" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {examData?.sections &&
        examData.sections.map((sec: any, sIdx: number) => (
          <div key={sIdx} className="p-5 bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl space-y-6">
            <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400 flex items-center gap-2">
              <FileText className="w-4 h-4" />
              <span>{sIdx + 1}. {sec.title}</span>
            </h3>

            {sec.sintesi && (
              <p className="text-xs text-slate-600 dark:text-slate-400 border-l border-blue-500/30 pl-3 leading-relaxed italic">
                {sec.sintesi}
                {renderSpeakButton(String(sec.sintesi || ""), `wb_sec_${sIdx}_sintesi`)}
              </p>
            )}

            {sec.glossary && sec.glossary.length > 0 && (
              <div className="p-3.5 bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5 flex-wrap">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Glossario: Concetti Chiave</span>
                  {renderSpeakButton(
                    sec.glossary.map((g: any) => `${g.term || ""}: ${g.definition || ""}`).join(". "),
                    `wb_sec_${sIdx}_glossary`
                  )}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                  {sec.glossary.map((g: any, gIdx: number) => (
                    <div key={gIdx} className="bg-slate-50/60 dark:bg-[#0C0F14]/20 p-2 rounded border border-slate-200/80 dark:border-white/5 space-y-0.5">
                      <span className="font-bold text-slate-800 dark:text-slate-200">{g.term}:</span>{" "}
                      <span className="text-slate-600 dark:text-slate-400">{g.definition}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sec.fillInTheBlank && sec.fillInTheBlank.length > 0 && (
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Riempi gli spazi vuoti:
                </p>
                <div className="space-y-3.5">
                  {sec.fillInTheBlank.map((fib: any, fIdx: number) => {
                    const userText = answers.wbFib[fib.id] || "";
                    const { before, after } = getFibSentenceParts(fib.sentence, extractFibExpected(fib));
                    return (
                      <div key={fib.id} id={`wb_sec_${sIdx}_fib_${fib.id || fIdx}`} className="p-3 bg-slate-50/90 dark:bg-[#0C0F14]/50 border border-slate-200/80 dark:border-white/5 rounded-xl leading-relaxed text-sm text-slate-700 dark:text-slate-300 transition-all">
                        <span>{before}</span>
                        <input
                          type="text"
                          aria-label={`Completamento sezione ${sIdx + 1}, frase ${fIdx + 1}`}
                          value={userText}
                          onChange={(e) => onInputFib(fib.id, e.target.value)}
                          placeholder="..."
                          className="mx-1.5 px-2.5 py-0.5 text-center bg-white dark:bg-[#131820] border-b-2 border-blue-500 text-blue-700 dark:text-blue-300 font-bold focus:outline-none focus:border-blue-300 w-36 text-sm select-text"
                        />
                        <span>{after}</span>
                        {renderSpeakButton(
                          `${before} spazio da completare ${after}`,
                          `wb_sec_${sIdx}_fib_${fib.id || fIdx}`
                        )}
                        {renderFlagButton(`wb_sec_${sIdx}_fib_${fib.id || fIdx}`, `completamento ${fIdx + 1}`)}
                        <QuestionMeta q={fib} tone="teal" />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {sec.multipleChoice && sec.multipleChoice.length > 0 && (
              <div className="space-y-4 pt-2">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Quesiti a scelta multipla:</span>
                </p>
                <div className="space-y-4">
                  {sec.multipleChoice.map((q: any, qIdx: number) => {
                    const userSel = answers.mc[q.id];
                    return (
                      <div key={q.id} id={`wb_sec_${sIdx}_mc_${q.id || qIdx}`} className="p-4 bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-3 transition-all">
                        <p className="font-medium text-slate-800 dark:text-slate-200 text-sm">
                          <span className="text-blue-700 dark:text-blue-400 font-bold mr-2">{qIdx + 1}.</span>
                          {q.question}
                          {renderSpeakButton(
                            `${q.question}. ${(q.options || []).map((o: string, i: number) => `Opzione ${i + 1}: ${o}`).join(". ")}`,
                            `wb_sec_${sIdx}_mc_${q.id || qIdx}`
                          )}
                          {renderFlagButton(`wb_sec_${sIdx}_mc_${q.id || qIdx}`, `quesito ${qIdx + 1}`)}
                          <QuestionMeta q={q} tone="teal" />
                        </p>
                        <QuestionFigure src={examData?.images?.[q.id]} />
                        <div className="grid grid-cols-1 gap-2 pl-2">
                          {q.options.map((opt: string, optIdx: number) => (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() => onSelectMC(q.id, optIdx)}
                              className={`p-3 rounded-xl border text-left text-xs transition-all flex items-center justify-between group ${
                                userSel === optIdx
                                  ? "bg-blue-500/15 border-blue-500 text-slate-900 dark:text-white font-medium shadow-sm"
                                  : "bg-white/90 dark:bg-[#131820]/60 border-slate-200/80 dark:border-white/5 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20 hover:text-slate-900 dark:hover:text-white"
                              }`}
                            >
                              <span>{opt}</span>
                              <div
                                className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                                  userSel === optIdx
                                    ? "border-blue-400 bg-blue-400/20 text-blue-700 dark:text-blue-400"
                                    : "border-slate-300 dark:border-slate-700 group-hover:border-slate-500"
                                }`}
                              >
                                {userSel === optIdx && <div className="w-1.5 h-1.5 bg-blue-400 rounded-full" />}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {sec.reflectionQuestions && sec.reflectionQuestions.length > 0 && (
              <div className="space-y-4 pt-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Domande di riflessione:
                </p>
                <div className="space-y-4">
                  {sec.reflectionQuestions.map((rq: any, rIdx: number) => {
                    const rqValue = answers.wbRq[rq.id] || "";
                    const wordCount = rqValue.trim() ? rqValue.trim().split(/\s+/).length : 0;
                    return (
                      <div key={rq.id} id={`wb_sec_${sIdx}_rq_${rq.id || rIdx}`} className="space-y-2 transition-all rounded-xl p-2 -m-2">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {rIdx + 1}. {rq.question}
                          {renderSpeakButton(String(rq.question || ""), `wb_sec_${sIdx}_rq_${rq.id || rIdx}`)}
                          {renderFlagButton(`wb_sec_${sIdx}_rq_${rq.id || rIdx}`, `domanda di riflessione ${rIdx + 1}`)}
                          <QuestionMeta q={rq} tone="teal" />
                        </p>
                        <textarea
                          aria-label={`Risposta alla domanda di riflessione ${rIdx + 1}`}
                          value={rqValue}
                          onChange={(e) => onInputRq(rq.id, e.target.value)}
                          placeholder="Inserisci la tua argomentazione ed i nessi logici..."
                          className="w-full min-h-[90px] p-3 bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-900 dark:text-white placeholder-slate-700 focus:outline-none focus:border-blue-500 transition-colors text-sm leading-relaxed select-text"
                        />
                        <div className="text-[11px] text-right text-slate-500">
                          {wordCount} parole {wordCount < 15 && "(severità minima adatta: 15-20 parole)"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {sec.checklist && sec.checklist.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-slate-200/80 dark:border-white/5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  <span>Checklist di Autoverifica:</span>
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  {sec.checklist.map((item: string, itemIdx: number) => {
                    const itemKey = `${sIdx}_${itemIdx}`;
                    const isChecked = !!checkedChecklist[itemKey];
                    return (
                      <label
                        key={itemIdx}
                        className="flex items-start gap-2.5 p-2 bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 hover:bg-slate-100 dark:hover:bg-[#0C0F14]/50 rounded-lg cursor-pointer select-none transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleChecklistItem(itemKey, !isChecked)}
                          className="mt-0.5 rounded border-[#DCE2EC] dark:border-white/10 accent-blue-500 focus:ring-0 focus:ring-offset-0 placeholder-transparent bg-white dark:bg-[#131820] w-3.5 h-3.5"
                        />
                        <span className={`${isChecked ? "line-through text-slate-500" : "text-slate-700 dark:text-slate-300"}`}>
                          {item}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ))}

      {examData?.reflectionQuestions && examData.reflectionQuestions.length > 0 && (
        <div className="p-5 bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl space-y-4">
          <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400 flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            <span>Domande di riflessione critiche</span>
          </h3>
          <div className="space-y-4">
            {examData.reflectionQuestions.map((rq: any, rIdx: number) => {
              const rqValue = answers.wbRq[rq.id] || "";
              const wordCount = rqValue.trim() ? rqValue.trim().split(/\s+/).length : 0;
              return (
                <div key={rq.id || rIdx} id={`wb_root_rq_${rq.id || rIdx}`} className="space-y-2 transition-all rounded-xl p-2 -m-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rIdx + 1}. {rq.question}
                    {renderSpeakButton(String(rq.question || ""), `wb_root_rq_${rq.id || rIdx}`)}
                    {renderFlagButton(`wb_root_rq_${rq.id || rIdx}`, `domanda di riflessione ${rIdx + 1}`)}
                    <QuestionMeta q={rq} tone="teal" />
                  </p>
                  <textarea
                    aria-label={`Risposta alla domanda di riflessione ${rIdx + 1}`}
                    value={rqValue}
                    onChange={(e) => onInputRq(rq.id, e.target.value)}
                    placeholder="Inserisci la tua argomentazione ed i nessi logici..."
                    className="w-full min-h-[90px] p-3 bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-900 dark:text-white placeholder-slate-700 focus:outline-none focus:border-blue-500 transition-colors text-sm leading-relaxed select-text"
                  />
                  <div className="text-[11px] text-right text-slate-500">
                    {wordCount} parole {wordCount < 15 && "(severità minima adatta: 15-20 parole)"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentExamQuestionsBody;
