import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Download,
  Copy,
  Check,
  FileSpreadsheet,
  KeyRound,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import type { SavedSubmission } from "../types";
import {
  buildElectronicRegisterCsv,
  GradebookExportPreset,
  RoundingMode,
} from "../utils/gradebookExport";
import {
  isZeroPiiSubmission,
  resolveZeroPiiDisplayName,
  ZeroPiiStudentEntry,
} from "../utils/zeroPiiRoster";
import { copyTextToClipboard, downloadBlobFile, isSubmissionPendingGrade } from "../utils";

const REGISTER_PREFS_STORAGE_KEY = "ea_register_export_prefs_v1";
const VALID_PRESETS = new Set<GradebookExportPreset>(["argo_didup", "classeviva", "axios", "standard"]);
const VALID_ROUNDING = new Set<RoundingMode>(["exact", "quarters", "halves", "integers"]);

function loadSavedRegisterPrefs(): {
  preset: GradebookExportPreset;
  roundingMode: RoundingMode;
  excludePending: boolean;
} {
  try {
    if (typeof window === "undefined") {
      return { preset: "argo_didup", roundingMode: "quarters", excludePending: false };
    }
    const raw = window.localStorage.getItem(REGISTER_PREFS_STORAGE_KEY);
    if (!raw) return { preset: "argo_didup", roundingMode: "quarters", excludePending: false };
    const parsed = JSON.parse(raw);
    const preset = VALID_PRESETS.has(parsed?.preset) ? (parsed.preset as GradebookExportPreset) : "argo_didup";
    const roundingMode = VALID_ROUNDING.has(parsed?.roundingMode) ? (parsed.roundingMode as RoundingMode) : "quarters";
    const excludePending = Boolean(parsed?.excludePending);
    return { preset, roundingMode, excludePending };
  } catch {
    return { preset: "argo_didup", roundingMode: "quarters", excludePending: false };
  }
}

function saveRegisterPrefs(preset: GradebookExportPreset, roundingMode: RoundingMode, excludePending: boolean): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      REGISTER_PREFS_STORAGE_KEY,
      JSON.stringify({ preset, roundingMode, excludePending })
    );
  } catch {
    // Ignore storage quota or iframe privacy restrictions
  }
}

export interface ElectronicRegisterExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  submissions: SavedSubmission[];
  scopeLabel: string;
  filenameBase?: string;
  blindMode: boolean;
  zeroPiiLookupMap: Map<string, ZeroPiiStudentEntry>;
  onOpenZeroPiiModal?: () => void;
  onExportComplete?: (message: string) => void;
}

const PRESET_OPTIONS: Array<{
  id: GradebookExportPreset;
  label: string;
  vendor: string;
  desc: string;
}> = [
  {
    id: "argo_didup",
    label: "Argo DidUP",
    vendor: "Argo Software",
    desc: "Voto decimale con virgola, notazione italiana, convalida e anti-copia.",
  },
  {
    id: "classeviva",
    label: "ClasseViva",
    vendor: "Gruppo Spaggiari",
    desc: "Colonne compatte con annotazioni didattiche ripulite da Markdown/HTML.",
  },
  {
    id: "axios",
    label: "Axios Registro",
    vendor: "Axios Italia",
    desc: "Voto proposto, voto tradizionale, stato convalida e note di classe/BES.",
  },
  {
    id: "standard",
    label: "Standard Completo",
    vendor: "Excel / Fogli Google",
    desc: "Tutte le 17 colonne (inclusi fila, originale IA, autovalutazione e BES).",
  },
];

const ROUNDING_OPTIONS: Array<{
  id: RoundingMode;
  label: string;
  example: string;
}> = [
  { id: "exact", label: "Esatto", example: "7,35" },
  { id: "quarters", label: "Quarti", example: "7,25 / 7¼" },
  { id: "halves", label: "Mezzi voti", example: "7,5 / 7½" },
  { id: "integers", label: "Interi", example: "7" },
];

function parseCsvRowsForPreview(csvText: string, maxDataRows = 5): {
  headers: string[];
  rows: string[][];
  totalDataRows: number;
} {
  const clean = csvText.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [], totalDataRows: 0 };

  const parseLine = (line: string): string[] => {
    const cells: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ";") {
        cells.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    return cells;
  };

  const headers = parseLine(lines[0]);
  const dataLines = lines.slice(1);
  const rows = dataLines.slice(0, maxDataRows).map(parseLine);
  return { headers, rows, totalDataRows: dataLines.length };
}

function csvToTsvForClipboard(csvText: string): string {
  const { headers, rows } = parseCsvRowsForPreview(csvText, Number.MAX_SAFE_INTEGER);
  if (headers.length === 0) return "";
  const sanitizeTab = (val: string) => val.replace(/[\t\r\n]+/g, " ");
  return [
    headers.map(sanitizeTab).join("\t"),
    ...rows.map((r) => r.map(sanitizeTab).join("\t")),
  ].join("\n");
}

export const ElectronicRegisterExportModal: React.FC<ElectronicRegisterExportModalProps> = ({
  isOpen,
  onClose,
  submissions,
  scopeLabel,
  filenameBase = "registro_elettronico",
  blindMode,
  zeroPiiLookupMap,
  onOpenZeroPiiModal,
  onExportComplete,
}) => {
  const initialPrefs = useMemo(() => loadSavedRegisterPrefs(), []);
  const [preset, setPreset] = useState<GradebookExportPreset>(initialPrefs.preset);
  const [roundingMode, setRoundingMode] = useState<RoundingMode>(initialPrefs.roundingMode);
  const [onlyValidated, setOnlyValidated] = useState<boolean>(false);
  const [excludePending, setExcludePending] = useState<boolean>(initialPrefs.excludePending);
  const [copiedTsv, setCopiedTsv] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveRegisterPrefs(preset, roundingMode, excludePending);
  }, [preset, roundingMode, excludePending]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const validatedCount = useMemo(
    () => submissions.filter((s) => Boolean(s.Convalida_Docente_At)).length,
    [submissions]
  );

  const pendingNvCount = useMemo(
    () => submissions.filter((s) => isSubmissionPendingGrade(s)).length,
    [submissions]
  );

  const activeSubmissions = useMemo(
    () =>
      submissions.filter((s) => {
        if (onlyValidated && !s.Convalida_Docente_At) return false;
        if (excludePending && isSubmissionPendingGrade(s)) return false;
        return true;
      }),
    [submissions, onlyValidated, excludePending]
  );

  const undecodedZeroPiiCount = useMemo(() => {
    if (blindMode) return 0;
    return activeSubmissions.filter(
      (s) => isZeroPiiSubmission(s) && !resolveZeroPiiDisplayName(s, zeroPiiLookupMap).isDecoded
    ).length;
  }, [activeSubmissions, blindMode, zeroPiiLookupMap]);

  const csvOutput = useMemo(
    () =>
      buildElectronicRegisterCsv(activeSubmissions, {
        preset,
        roundingMode,
        blindMode,
        onlyValidated: false,
      }),
    [activeSubmissions, preset, roundingMode, blindMode]
  );

  const preview = useMemo(() => parseCsvRowsForPreview(csvOutput, 5), [csvOutput]);

  if (!isOpen) return null;

  const selectedPresetMeta = PRESET_OPTIONS.find((p) => p.id === preset) || PRESET_OPTIONS[0];

  const handleDownloadCsv = () => {
    if (activeSubmissions.length === 0) return;
    const dateSlug = new Date().toISOString().split("T")[0];
    const cleanBase = filenameBase
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "registro";
    const blindSuffix = blindMode ? "_cieco" : "";
    const filename = `${cleanBase}_${preset}${blindSuffix}_${dateSlug}.csv`;

    downloadBlobFile(csvOutput, filename, "text/csv;charset=utf-8;", 1000);

    const identityNote = blindMode
      ? "Modalità Cieca GDPR"
      : undecodedZeroPiiCount > 0
      ? `${undecodedZeroPiiCount} pseudonimizzate con solo codice`
      : "con nomi reali";
    onExportComplete?.(
      `✅ CSV ${selectedPresetMeta.label} scaricato (${activeSubmissions.length} voti · ${identityNote}).`
    );
    onClose();
  };

  const handleCopyTsv = async () => {
    if (activeSubmissions.length === 0) return;
    const tsv = csvToTsvForClipboard(csvOutput);
    const ok = await copyTextToClipboard(tsv);
    if (!ok) return;
    setCopiedTsv(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedTsv(false), 2200);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Esporta per Registro Elettronico"
      onClick={onClose}
      className="fixed inset-0 z-[9995] bg-slate-900/50 dark:bg-[#06090F]/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-slate-100 dark:bg-[#0D1119] border border-[#E2DFD6] dark:border-white/[0.1] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.7)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2DFD6] dark:border-white/[0.08] bg-white dark:bg-[#101622] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-[#F3F5F8] truncate">
                Esporta per Registro Elettronico
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] truncate">
                {scopeLabel} · {submissions.length} {submissions.length === 1 ? "consegna disponibile" : "consegne disponibili"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra esportazione registro"
            className="p-1.5 rounded-xl bg-slate-900/[0.03] dark:bg-white/[0.04] hover:bg-white/[0.1] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Privacy / Zero-PII Honest Status Banner */}
          {blindMode ? (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
              <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>
                <b>Modalità Cieca GDPR attiva:</b> i nomi reali sono sostituiti con codici pseudonimi opachi (`STU-XXXXXX`). Disattivala dalla barra del registro se vuoi esportare i nomi reali.
              </span>
            </div>
          ) : undecodedZeroPiiCount > 0 ? (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-100">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  <b>{undecodedZeroPiiCount}</b> {undecodedZeroPiiCount === 1 ? "consegna pseudonimizzata contiene solo il codice anonimo" : "consegne pseudonimizzate contengono solo il codice anonimo"}: carica il tuo file locale <code className="font-mono text-amber-700 dark:text-amber-300">.zeropii.json</code> per esportare Cognome e Nome reali.
                </span>
              </div>
              {onOpenZeroPiiModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenZeroPiiModal();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-800 dark:text-amber-200 font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Carica chiave locale</span>
                </button>
              )}
            </div>
          ) : null}

          {/* Step 1: Register Preset */}
          <div className="space-y-2">
            <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-[#8E9AAE]">
              1. Formato Registro Elettronico
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {PRESET_OPTIONS.map((opt) => {
                const active = preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreset(opt.id)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-emerald-500/12 border-emerald-500/45 text-slate-900 dark:text-[#F3F5F8]"
                        : "bg-white dark:bg-[#101622] border-[#E2DFD6] dark:border-white/[0.08] text-slate-700 dark:text-[#C6D0DF] hover:border-slate-300 dark:hover:border-white/[0.18]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                    </div>
                    <p className="text-[10px] font-mono text-[#9A6B20] dark:text-[#D4A55A] mt-0.5">{opt.vendor}</p>
                    <p className="text-[10.5px] text-slate-600 dark:text-[#8E9AAE] mt-1.5 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Rounding & Validation Filter */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#101622] border border-[#E2DFD6] dark:border-white/[0.08] space-y-2.5">
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-[#8E9AAE]">
                2. Arrotondamento Docimologico Voti
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {ROUNDING_OPTIONS.map((r) => {
                  const active = roundingMode === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRoundingMode(r.id)}
                      className={`px-2 py-2 rounded-lg border text-center transition-colors cursor-pointer ${
                        active
                          ? "bg-emerald-500 text-[#04140E] border-emerald-400 font-bold"
                          : "bg-slate-100 dark:bg-[#090D14] text-slate-700 dark:text-[#C6D0DF] border-[#E2DFD6] dark:border-white/[0.08] hover:border-white/[0.18]"
                      }`}
                    >
                      <span className="block text-[11px] leading-tight">{r.label}</span>
                      <span
                        className={`block text-[10px] font-mono mt-0.5 ${
                          active ? "text-[#04140E]/80" : "text-slate-600 dark:text-[#8E9AAE]"
                        }`}
                      >
                        {r.example}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-[#101622] border border-[#E2DFD6] dark:border-white/[0.08] flex flex-col justify-between gap-2.5">
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-[#8E9AAE]">
                3. Filtri di Esportazione
              </label>
              <div className="space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyValidated}
                    onChange={(e) => setOnlyValidated(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700 dark:text-[#C6D0DF] leading-snug">
                    Solo voti già convalidati dal docente (
                    <b className="font-mono text-emerald-700 dark:text-emerald-300">{validatedCount}</b> su{" "}
                    <b className="font-mono text-slate-900 dark:text-white">{submissions.length}</b>)
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={excludePending}
                    onChange={(e) => setExcludePending(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700 dark:text-[#C6D0DF] leading-snug">
                    Escludi consegne in attesa <code className="font-mono text-amber-700 dark:text-amber-300">N.V.</code>
                    {pendingNvCount > 0 ? (
                      <> (<b className="font-mono text-amber-700 dark:text-amber-300">{pendingNvCount}</b> presenti)</>
                    ) : (
                      <span className="text-slate-500 dark:text-[#7D8A9F]"> (nessuna N.V.)</span>
                    )}
                  </span>
                </label>
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-[#7D8A9F]">
                Le tue preferenze di registro e arrotondamento vengono salvate localmente nel browser. CSV UTF-8 con separatore `;` protetto da formula injection.
              </p>
            </div>
          </div>

          {/* Live Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-[#8E9AAE]">
                Anteprima righe esportate ({preview.totalDataRows} {preview.totalDataRows === 1 ? "riga" : "righe"} totali)
              </span>
              {preview.totalDataRows > preview.rows.length && (
                <span className="text-[10px] font-mono text-slate-500 dark:text-[#7D8A9F]">
                  Mostrate le prime {preview.rows.length} righe
                </span>
              )}
            </div>

            {preview.totalDataRows === 0 ? (
              <div className="p-6 rounded-xl bg-slate-100 dark:bg-[#090D14] border border-[#E2DFD6] dark:border-white/[0.08] text-center text-xs text-slate-600 dark:text-[#8E9AAE]">
                {onlyValidated
                  ? "Nessuna consegna risulta ancora convalidata dal docente in questa selezione. Disattiva il filtro convalida oppure convalida prima i voti."
                  : excludePending && pendingNvCount > 0
                  ? "Tutte le consegne selezionate sono ancora in attesa (N.V.). Disattiva il filtro di esclusione N.V. oppure completa prima la correzione."
                  : "Nessuna consegna disponibile per l'esportazione."}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E2DFD6] dark:border-white/[0.08] bg-slate-100 dark:bg-[#090D14] overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-[#E2DFD6] dark:border-white/[0.08] bg-white dark:bg-[#101622]">
                      {preview.headers.map((h, i) => (
                        <th
                          key={i}
                          className="px-2.5 py-2 font-mono text-[10px] font-semibold text-slate-600 dark:text-[#8E9AAE] whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {preview.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02]">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-2.5 py-1.5 text-slate-800 dark:text-[#D5DCE6] whitespace-nowrap max-w-[220px] truncate"
                            title={cell}
                          >
                            {cell || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E2DFD6] dark:border-white/[0.08] bg-white dark:bg-[#101622] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-slate-900/[0.03] dark:bg-white/[0.04] hover:bg-slate-900/[0.07] dark:hover:bg-white/[0.08] border border-[#E2DFD6] dark:border-white/[0.08] text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] cursor-pointer transition-colors"
          >
            Annulla
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={activeSubmissions.length === 0}
              onClick={handleCopyTsv}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#161E2E] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] disabled:opacity-40 border border-[#E2DFD6] dark:border-white/[0.1] text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Copia la tabella negli appunti pronta da incollare in Excel, Google Sheets o nel registro"
            >
              {copiedTsv ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#9A6B20] dark:text-[#D4A55A]" />
              )}
              <span>{copiedTsv ? "Tabella copiata!" : "Copia per Excel / Fogli"}</span>
            </button>

            <button
              type="button"
              disabled={activeSubmissions.length === 0}
              onClick={handleDownloadCsv}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#04140E] font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                Scarica CSV {selectedPresetMeta.label} ({activeSubmissions.length})
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ElectronicRegisterExportModal;
