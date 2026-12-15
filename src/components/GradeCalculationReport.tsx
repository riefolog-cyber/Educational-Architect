import React, { useEffect, useRef, useState } from "react";
import { Calculator, Check, Copy, Info } from "lucide-react";
import { copyTextToClipboard, GradeBreakdownResult } from "../utils";

interface GradeCalculationReportProps {
  breakdown: GradeBreakdownResult;
  /** When true, formats with clean white-paper styling suitable for printable A4 reports */
  isPrintMode?: boolean;
}

export default function GradeCalculationReport({
  breakdown,
  isPrintMode = false,
}: GradeCalculationReportProps) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimer.current !== null) {
        window.clearTimeout(copyTimer.current);
      }
    };
  }, []);

  const handleCopyExplanation = async () => {
    const text = [
      `DETTAGLIO CALCOLO VOTO: ${breakdown.finalGradeFormatted}`,
      ...(breakdown.registeredGradeFormatted
        ? [`Voto attualmente registrato: ${breakdown.registeredGradeFormatted}`]
        : []),
      `Tipologia: ${breakdown.formulaTitle}`,
      `Formula: ${breakdown.formulaSummary}`,
      "",
      ...breakdown.explanationLines,
    ].join("\n");

    const ok = await copyTextToClipboard(text);
    if (!ok || !mountedRef.current) return;

    setCopied(true);
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => {
      if (mountedRef.current) setCopied(false);
    }, 2000);
  };

  const hasSubjectiveWeights =
    breakdown.subjectivePart?.isWeighted ??
    (breakdown.subjectivePart?.items.some((item) => (item.weight ?? 1) !== 1) || false);
  const hasPendingSubjective = (breakdown.pendingSubjectiveCount ?? 0) > 0;
  const isSubjectivePendingOnly = breakdown.isSubjectivePendingOnly === true;

  if (isPrintMode) {
    return (
      <div className="p-3.5 bg-slate-50 border border-slate-300 rounded-xl space-y-2.5 text-xs text-slate-800">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
            <Calculator className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Composizione del Voto e Media delle Valutazioni Singole ({breakdown.finalGradeFormatted})</span>
          </div>
          <span className="px-2 py-0.5 rounded font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px]">
            {breakdown.formulaTitle}
          </span>
        </div>

        {breakdown.registeredGradeFormatted && (
          <p className="px-2 py-1 rounded bg-amber-50 border border-amber-200 text-[10px] text-amber-800">
            Voto attualmente registrato: <b>{breakdown.registeredGradeFormatted}</b> • Formula attuale: <b>{breakdown.finalGradeFormatted}</b>
          </p>
        )}

        {/* Formula summary */}
        <div className="p-2 bg-white border border-slate-200 rounded-lg font-mono text-[11px] text-slate-900 font-bold text-center">
          {breakdown.formulaSummary}
        </div>

        {/* Components Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          {breakdown.objectivePart && (
            <div className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1">
              <span className="font-bold text-slate-900 block">
                {breakdown.objectivePart.name}
                {breakdown.objectivePart.isWeighted && (
                  <span className="ml-1 text-[9px] font-normal text-emerald-700">(pesi didattici)</span>
                )}
              </span>
              <p className="text-slate-600">
                Esatte: <b>{breakdown.objectivePart.score}/{breakdown.objectivePart.total}</b> • Accuratezza: <b>{breakdown.objectivePart.percentage}%</b>
              </p>
              <p className="text-slate-600">
                Voto componente: <b>{breakdown.objectivePart.gradeOutOf10}/10</b> • Peso: <b>{breakdown.objectivePart.weightPct}%</b> (<b>{breakdown.objectivePart.pointsEarned} pt</b>)
              </p>
            </div>
          )}

          {breakdown.subjectivePart && (
            <div className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1">
              <span className="font-bold text-slate-900 block">{breakdown.subjectivePart.name}</span>
              <div className="flex flex-wrap gap-1 my-1">
                {breakdown.subjectivePart.items.map((it, idx) => (
                  <span key={idx} className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${it.pending ? "bg-amber-50 border-amber-300 text-amber-800" : "bg-slate-100 border-slate-300 text-slate-800"}`}>
                    Q{it.number}: <b>{it.pending ? "in attesa" : `${it.score}/10`}</b>
                    {it.weight && it.weight !== 1 ? ` ·×${it.weight}` : ""}
                  </span>
                ))}
              </div>
              <p className="text-slate-600">
                {isSubjectivePendingOnly ? (
                  <>Media: <b>N.V. (in attesa)</b> • Peso: <b>{breakdown.subjectivePart.weightPct}%</b></>
                ) : (
                  <>
                    {hasSubjectiveWeights ? "Media ponderata" : "Media quesiti"}: <b>{breakdown.subjectivePart.averageScore}/10</b> • Peso: <b>{breakdown.subjectivePart.weightPct}%</b> (<b>{breakdown.subjectivePart.pointsEarned} pt</b>)
                  </>
                )}
              </p>
            </div>
          )}
        </div>

        {/* Explanation lines */}
        <div className="space-y-1 pt-1 text-[10.5px] text-slate-700">
          {breakdown.explanationLines.map((line, idx) => (
            <p key={idx} className="leading-relaxed">
              • {line}
            </p>
          ))}
        </div>
      </div>
    );
  }

  // Web Dual-Theme UI format for StudentView & TeacherDashboard (Atelier Scolastico)
  return (
    <div className="p-4 sm:p-5 ea-surface rounded-2xl space-y-3.5 animate-fadeIn text-left">
      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#E2DFD6] dark:border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 bg-emerald-500/10 border border-emerald-600/25 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 rounded-lg">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-display font-bold text-slate-900 dark:text-[#EFF3F8] flex items-center gap-1.5">
              <span>Dettaglio calcolo e media del voto</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono font-normal">({breakdown.finalGradeFormatted})</span>
            </h4>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300/90 font-mono">{breakdown.formulaTitle}</p>
            {breakdown.registeredGradeFormatted && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
                Registrato: <b>{breakdown.registeredGradeFormatted}</b> · formula attuale: <b>{breakdown.finalGradeFormatted}</b>
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyExplanation}
          className="px-2.5 py-1.5 bg-[#F0EEE7] dark:bg-[#161E2E] hover:bg-[#E7E4DA] dark:hover:bg-[#1E293B] text-slate-800 dark:text-slate-200 border border-[#E2DFD6] dark:border-white/[0.1] text-[11px] font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          title="Copia spiegazione calcolo da incollare sul registro elettronico"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#9A6B20] dark:text-[#D4A55A]" />}
          <span>{copied ? "Copiato" : "Copia formula per registro"}</span>
        </button>
      </div>

      {/* Mathematical formula readout */}
      <div className="p-2.5 bg-[#F0EEE7] dark:bg-[#090D14] border border-emerald-600/25 dark:border-emerald-500/25 rounded-xl font-mono text-xs text-emerald-800 dark:text-emerald-300 font-semibold text-center tracking-wide tabular-nums">
        {breakdown.formulaSummary}
      </div>

      {/* Components Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {breakdown.objectivePart && (
          <div className="p-3 bg-[#F7F6F2] dark:bg-[#090D14] border border-[#E2DFD6] dark:border-white/[0.08] rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <span>{breakdown.objectivePart.name}</span>
                {breakdown.objectivePart.isWeighted && (
                  <span className="text-[10px] font-normal text-slate-600 dark:text-slate-400">(pesi didattici)</span>
                )}
              </span>
              <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                Peso {breakdown.objectivePart.weightPct}%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center pt-1.5 border-t border-[#E2DFD6] dark:border-white/[0.06]">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Esatte</span>
                <span className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                  {breakdown.objectivePart.score}/{breakdown.objectivePart.total}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  {breakdown.objectivePart.isWeighted ? "Voto ponderato" : "Voto base"}
                </span>
                <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                  {breakdown.objectivePart.gradeOutOf10}/10
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Punti</span>
                <span className="text-sm font-bold text-[#9A6B20] dark:text-[#D4A55A] font-mono tabular-nums">
                  +{breakdown.objectivePart.pointsEarned} pt
                </span>
              </div>
            </div>
          </div>
        )}

        {breakdown.subjectivePart && (
          <div className="p-3 bg-[#F7F6F2] dark:bg-[#090D14] border border-[#E2DFD6] dark:border-white/[0.08] rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#8A5D16] dark:text-[#E6C282]">
                {breakdown.subjectivePart.name}
              </span>
              <span className="text-[11px] font-mono font-semibold text-[#8A5D16] dark:text-[#E6C282] tabular-nums">
                Peso {breakdown.subjectivePart.weightPct}%
              </span>
            </div>

            {/* List of single question scores and average */}
            <div className="space-y-1.5 pt-1.5 border-t border-[#E2DFD6] dark:border-white/[0.06]">
              <div className="flex items-center justify-between text-[11px] gap-2">
                <span className="text-slate-600 dark:text-slate-400">Voti singoli quesiti:</span>
                <div className="flex flex-wrap gap-1 justify-end">
                  {breakdown.subjectivePart.items.map((it, idx) => (
                    <span
                      key={idx}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border tabular-nums ${
                        it.pending
                          ? "bg-amber-500/12 text-amber-800 dark:text-amber-200 border-amber-500/35"
                          : "bg-white dark:bg-[#101622] text-slate-900 dark:text-[#EFF3F8] border-[#E2DFD6] dark:border-white/[0.1]"
                      }`}
                      title={it.pending ? `${it.label} — in attesa di valutazione` : it.label}
                    >
                      Q{it.number}: <b>{it.pending ? "in attesa" : `${it.score}/10`}</b>
                      {it.weight && it.weight !== 1 ? ` ·×${it.weight}` : ""}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center pt-1.5 border-t border-[#E2DFD6] dark:border-white/[0.06]">
                <div>
                  <span className="text-[9px] uppercase text-slate-500 dark:text-[#7D8A9F] block">
                    {hasSubjectiveWeights ? "Media Ponderata" : "Media Aritmetica"}
                  </span>
                  <span className="text-sm font-bold text-[#8A5D16] dark:text-[#E6C282] font-mono">
                    {isSubjectivePendingOnly ? "N.V." : `${breakdown.subjectivePart.averageScore}/10`}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase text-slate-500 dark:text-[#7D8A9F] block">Punti</span>
                  <span className="text-sm font-bold text-[#9A6B20] dark:text-[#D4A55A] font-mono">
                    {isSubjectivePendingOnly ? "—" : `+${breakdown.subjectivePart.pointsEarned} pt`}
                  </span>
                </div>
              </div>

              {hasPendingSubjective && (
                <p className="text-[10px] text-amber-700 dark:text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1">
                  {breakdown.pendingSubjectiveCount} domanda/e in attesa di valutazione.
                  {breakdown.isEvaluationHeld
                    ? " Il voto resta N.V. fino alla correzione."
                    : isSubjectivePendingOnly
                    ? " Il voto resta N.V. fino alla correzione."
                    : " Concorrono come 0/10 fino alla correzione."}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {hasPendingSubjective && !breakdown.subjectivePart && (
        <p className="text-[10px] text-amber-700 dark:text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1">
          {breakdown.isEvaluationHeld
            ? `${breakdown.pendingSubjectiveCount} domanda/e aperta/e con risposta scritta non ancora valutata/e: il voto resta N.V. fino alla correzione del docente.`
            : `${breakdown.pendingSubjectiveCount} domanda/e aperta/e in attesa: non incluse nel voto di riserva, calcolato sulla sola parte oggettiva.`}
        </p>
      )}

      {/* Step by step bullet list */}
      <div className="p-3 bg-slate-100 dark:bg-[#090D14] rounded-xl border border-slate-200/80 dark:border-white/[0.06] space-y-1.5 text-xs text-slate-700 dark:text-[#C6D0DF]">
        <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-[#8E9AAE] flex items-center gap-1.5">
          <Info className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
          <span>Spiegazione Docimologica per lo Studente e la Famiglia:</span>
        </p>
        <ul className="space-y-1 text-[11px] text-slate-700 dark:text-[#C6D0DF] pl-1">
          {breakdown.explanationLines.map((line, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">✓</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
