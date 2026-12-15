import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Printer, Download, FileSpreadsheet, RefreshCw, ShieldCheck } from "lucide-react";
import type { SavedSubmission } from "../types";
import { buildExamLedgerSummary } from "../utils/examAnalytics";
import { formatItalianScholasticGrade } from "../utils";

export interface PrintableLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  submissions: SavedSubmission[];
  examTitle?: string;
  pin?: string;
  blindMode?: boolean;
  filterLabel?: string;
  onNotify?: (type: "success" | "error", message: string) => void;
}

export default function PrintableLedgerModal({
  isOpen,
  onClose,
  submissions,
  examTitle,
  pin,
  blindMode = false,
  filterLabel,
  onNotify,
}: PrintableLedgerModalProps) {
  const [includeSignature, setIncludeSignature] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("printing-report-modal");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.classList.remove("printing-report-modal");
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  const summary = useMemo(
    () =>
      isOpen
        ? buildExamLedgerSummary(submissions, {
            examTitle,
            pin,
            blindMode,
            filterLabel,
          })
        : null,
    [isOpen, submissions, examTitle, pin, blindMode, filterLabel]
  );

  if (!isOpen || !summary) return null;

  const avgFormatted =
    summary.distribution.meanGrade !== null
      ? formatItalianScholasticGrade(summary.distribution.meanGrade)
      : "N.V.";
  const medFormatted =
    summary.distribution.medianGrade !== null
      ? formatItalianScholasticGrade(summary.distribution.medianGrade)
      : "N.V.";
  const passText =
    summary.distribution.passRate !== null
      ? `${summary.distribution.passRate}% (${summary.distribution.passCount}/${summary.distribution.gradedCount})`
      : "N.V.";

  const generatedAtLabel = new Date().toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const todayLabel = new Date().toLocaleDateString("it-IT");

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setDownloadError(null);
    try {
      const { exportExamLedgerPdf } = await import("../utils/pdfExport");
      await exportExamLedgerPdf(submissions, {
        examTitle,
        pin,
        blindMode,
        filterLabel,
        includeSignature,
      });
      onNotify?.("success", `Tabellone Scrutinio PDF scaricato per "${summary.examTitle}".`);
    } catch (err: any) {
      const msg = err?.message || "Impossibile generare il Tabellone PDF. Usa 'Stampa / Salva PDF' per salvare in A4.";
      setDownloadError(msg);
      onNotify?.("error", msg);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tabellone scrutinio stampabile in A4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="printable-report-overlay fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 dark:bg-[#06090F]/85 backdrop-blur-sm overflow-y-auto animate-fadeIn"
    >
      <div className="printable-report-shell bg-white dark:bg-[#101622] border border-[#E2DFD6] dark:border-white/[0.1] rounded-2xl w-full max-w-5xl max-h-[95vh] flex flex-col shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden my-auto">
        {/* Top Action Bar (hidden during print) */}
        <div className="print:hidden p-4 bg-slate-100 dark:bg-[#090D14] border-b border-[#E2DFD6] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight truncate">
                Tabellone Scrutinio A4 — {summary.examTitle}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE]">
                {summary.totalStudents} {summary.totalStudents === 1 ? "studente" : "studenti"} · Media {avgFormatted}
                {summary.blindMode ? " · Modalità GDPR Cieca" : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#161E2E] border border-[#E2DFD6] dark:border-white/[0.08] text-[11px] text-slate-700 dark:text-[#C6D0DF] flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSignature}
                onChange={(e) => setIncludeSignature(e.target.checked)}
                className="accent-emerald-500 cursor-pointer"
              />
              <span>Spazio Firma</span>
            </label>

            <button
              type="button"
              disabled={downloadingPdf || summary.totalStudents === 0}
              onClick={handleDownloadPdf}
              className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              title="Scarica il file PDF vettoriale A4 sul dispositivo"
            >
              {downloadingPdf ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{downloadingPdf ? "Generazione..." : "Scarica PDF"}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Apri la finestra di stampa del browser (stampa su carta o Salva come PDF)"
            >
              <Printer className="w-4 h-4" />
              <span>Stampa / Salva PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi anteprima tabellone"
              className="p-2 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-xl bg-white dark:bg-[#161E2E] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] border border-[#E2DFD6] dark:border-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {downloadError && (
          <div className="print:hidden px-4 py-2.5 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-500/30 text-xs text-rose-800 dark:text-rose-200">
            {downloadError}
          </div>
        )}

        {/* Printable A4 White Sheet Area */}
        <div className="printable-report-scroll overflow-y-auto p-4 sm:p-8 bg-slate-100 dark:bg-[#090D14] text-left print:p-0 print:bg-white print:text-black">
          <div className="max-w-4xl mx-auto bg-white text-slate-900 p-6 sm:p-10 rounded-2xl shadow-xl print:shadow-none print:p-0 print:rounded-none print:max-w-none text-xs font-sans space-y-5">
            {/* Official Header Box */}
            <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 sm:p-5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] tracking-widest uppercase font-bold text-emerald-700">
                  Educational Architect | Verbale e Tabellone Scrutinio Prova
                </p>
                {summary.blindMode && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold uppercase">
                    <ShieldCheck className="w-3 h-3" />
                    GDPR Cieco
                  </span>
                )}
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-950 leading-snug">
                {summary.examTitle}
              </h1>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">PIN:</span> {summary.pin}
                <span className="mx-2 text-slate-300">|</span>
                <span className="font-semibold text-slate-800">Tipo:</span> {summary.tipo}
                <span className="mx-2 text-slate-300">|</span>
                <span className="font-semibold text-slate-800">Classi:</span>{" "}
                {summary.classes.join(", ") || "—"}
                <span className="mx-2 text-slate-300">|</span>
                <span className="font-semibold text-slate-800">Filtro:</span> {summary.filterLabel}
              </p>
              <p className="text-[11px] text-slate-500">
                Generato il {generatedAtLabel} · Studenti: {summary.totalStudents} · Convalidati:{" "}
                {summary.validatedCount}/{summary.totalStudents}
              </p>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-100/90 border border-slate-200 rounded-xl p-3.5 print-break-avoid">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Media Classe
                </p>
                <p className="text-base font-extrabold text-slate-950 mt-0.5 tabular-nums">
                  {avgFormatted}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Mediana
                </p>
                <p className="text-base font-extrabold text-slate-950 mt-0.5 tabular-nums">
                  {medFormatted}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Sufficienze (&ge; 6)
                </p>
                <p className="text-base font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                  {passText}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Segnalazioni
                </p>
                <p className="text-base font-extrabold text-slate-950 mt-0.5 tabular-nums">
                  {summary.totalViolations}
                </p>
              </div>
            </div>

            {/* Distribution + Fila A/B Equity */}
            <div className="space-y-2 print-break-avoid">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                Distribuzione per Fasce di Voto
              </p>
              <div className="flex flex-wrap gap-2">
                {summary.distribution.buckets.map((b) => (
                  <span
                    key={b.shortLabel}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 tabular-nums"
                  >
                    <strong className="text-slate-900">{b.shortLabel}:</strong> {b.count} ({b.percent}%)
                  </span>
                ))}
              </div>
              {summary.filaEquity.hasMixedFila && (
                <p className="text-[11px] font-semibold text-slate-800 pt-1">
                  Equità Fila A / Fila B: Fila A ({summary.filaEquity.filaA.count} st., media{" "}
                  {summary.filaEquity.filaA.averageFormatted}) vs Fila B ({summary.filaEquity.filaB.count} st., media{" "}
                  {summary.filaEquity.filaB.averageFormatted})
                  {summary.filaEquity.gradeDelta !== null
                    ? ` — Scarto ${summary.filaEquity.gradeDelta} pt`
                    : ""}
                </p>
              )}
            </div>

            {/* Student Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-800 text-white uppercase tracking-wider text-[10px]">
                    <th className="py-2 px-2.5 font-bold w-8">#</th>
                    <th className="py-2 px-2.5 font-bold">
                      {summary.blindMode ? "Codice Cieco" : "Studente"}
                    </th>
                    <th className="py-2 px-2 font-bold">Classe</th>
                    <th className="py-2 px-2 font-bold">Fila</th>
                    <th className="py-2 px-2.5 font-bold">Voto / Quesiti</th>
                    <th className="py-2 px-2 font-bold">Autov.</th>
                    <th className="py-2 px-2 font-bold">Stato</th>
                    <th className="py-2 px-2.5 font-bold">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.rows.map((row, idx) => {
                    const isBelowPass =
                      row.finalGrade === "N.V." ||
                      (row.numericGrade !== null && row.numericGrade < 6);
                    const gradeWithQuestions = row.correctQuestionsLabel
                      ? `${row.finalGrade} (${row.correctQuestionsLabel})`
                      : row.finalGrade;
                    return (
                      <tr
                        key={row.submissionId || `row_${idx}`}
                        className={idx % 2 === 1 ? "bg-slate-50/90" : "bg-white"}
                      >
                        <td className="py-2 px-2.5 text-slate-500 font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-900">
                          {row.studentLabel}
                        </td>
                        <td className="py-2 px-2 text-slate-700 font-mono">{row.className}</td>
                        <td className="py-2 px-2 text-slate-700">{row.assignedFila}</td>
                        <td
                          className={`py-2 px-2.5 font-bold tabular-nums ${
                            isBelowPass ? "text-rose-700" : "text-emerald-700"
                          }`}
                        >
                          {gradeWithQuestions}
                        </td>
                        <td className="py-2 px-2 text-slate-600 tabular-nums">{row.selfGrade}</td>
                        <td className="py-2 px-2 text-slate-700">{row.validatedLabel}</td>
                        <td className="py-2 px-2.5 text-slate-600">{row.notes}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Official Signature Footer */}
            {includeSignature && (
              <div className="pt-6 mt-4 border-t border-slate-300 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6 print-break-avoid">
                <div className="text-[11px] text-slate-600">
                  <p>
                    <span className="font-semibold text-slate-800">Data:</span> {todayLabel}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Documento riepilogativo generato da Educational Architect
                  </p>
                </div>
                <div className="w-60 text-center">
                  <div className="border-b border-slate-500 h-8" />
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 mt-1.5">
                    Firma del Docente
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
