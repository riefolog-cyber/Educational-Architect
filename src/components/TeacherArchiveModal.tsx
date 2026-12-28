import React, { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  Archive,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import type { LiveSessionSummary, SavedSubmission } from "../types";
import {
  type ArchiveAgePreset,
  buildArchiveJsonPayload,
  buildArchiveSummaryCsv,
  selectArchivableSessions,
  selectSubmissionsForArchive,
} from "../utils/archiveCleanup";
import { downloadBlobFile } from "../utils";
import { useDialogFocusTrap } from "../hooks/useDialogFocusTrap";

export interface ArchiveExamOption {
  key: string;
  pin: string;
  title: string;
  count: number;
  latestDate: string;
}

export interface TeacherArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacherEmail: string;
  submissions: SavedSubmission[];
  examOptions: ArchiveExamOption[];
  activeSessions: LiveSessionSummary[];
  getExamKey: (sub: SavedSubmission) => string;
  onPurgeArchived: (
    submissionIds: string[],
    sessionPins: string[],
    onProgress: (done: number, total: number) => void
  ) => Promise<{ deletedSubmissions: number; deletedSessions: number }>;
}

const PRESET_OPTIONS: Array<{ id: ArchiveAgePreset; label: string; hint: string }> = [
  { id: "30d", label: "Oltre 30 giorni", hint: "Consegne più vecchie di 1 mese" },
  { id: "90d", label: "Oltre 90 giorni", hint: "Trimestre / quadrimestre concluso" },
  { id: "180d", label: "Oltre 180 giorni", hint: "Più di 6 mesi fa" },
  {
    id: "prev_school_year",
    label: "Anno scolastico precedente",
    hint: "Tutto ciò che precede il 1° settembre",
  },
  {
    id: "custom_exams",
    label: "Scegli singole prove",
    hint: "Seleziona manualmente le prove da archiviare",
  },
];

export const TeacherArchiveModal: React.FC<TeacherArchiveModalProps> = ({
  isOpen,
  onClose,
  teacherEmail,
  submissions,
  examOptions,
  activeSessions,
  getExamKey,
  onPurgeArchived,
}) => {
  const [preset, setPreset] = useState<ArchiveAgePreset>("90d");
  const [selectedExamKeys, setSelectedExamKeys] = useState<Set<string>>(new Set());
  const [includeSessions, setIncludeSessions] = useState<boolean>(true);
  const [exportedFingerprint, setExportedFingerprint] = useState<string | null>(null);
  const [confirmSavedZip, setConfirmSavedZip] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [purging, setPurging] = useState<boolean>(false);
  const [purgeProgress, setPurgeProgress] = useState<{ done: number; total: number } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  busyRef.current = purging || exporting;

  useDialogFocusTrap(isOpen, dialogRef, {
    onEscape: () => {
      if (!busyRef.current) onCloseRef.current();
    },
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setExportedFingerprint(null);
      setConfirmSavedZip(false);
      setStatusMessage(null);
    }
  }, [isOpen]);

  const matchingSubmissions = useMemo(
    () =>
      selectSubmissionsForArchive(submissions, {
        preset,
        selectedExamKeys,
        getExamKey,
      }),
    [submissions, preset, selectedExamKeys, getExamKey]
  );

  const selectedPins = useMemo(() => {
    const pins = new Set<string>();
    if (preset === "custom_exams") {
      for (const opt of examOptions) {
        const cleanPin = String(opt.pin || "").trim();
        if (
          selectedExamKeys.has(opt.key) &&
          cleanPin &&
          cleanPin !== "Senza PIN" &&
          cleanPin !== "—" &&
          cleanPin !== "-"
        ) {
          pins.add(cleanPin.toUpperCase());
        }
      }
    }
    return pins;
  }, [preset, examOptions, selectedExamKeys]);

  const matchingSessions = useMemo(
    () =>
      includeSessions
        ? selectArchivableSessions(activeSessions, {
            preset,
            selectedPins,
          })
        : [],
    [includeSessions, activeSessions, preset, selectedPins]
  );

  const selectionFingerprint = useMemo(() => {
    const subIds = matchingSubmissions
      .map((s) => s.id)
      .sort()
      .join(",");
    const pins = matchingSessions
      .map((s) => s.pin)
      .sort()
      .join(",");
    return `${preset}|${subIds}|${pins}`;
  }, [preset, matchingSubmissions, matchingSessions]);

  const hasExportedCurrentSelection =
    exportedFingerprint !== null && exportedFingerprint === selectionFingerprint;

  if (!isOpen) return null;

  const toggleExamKey = (key: string) => {
    setSelectedExamKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setConfirmSavedZip(false);
    setStatusMessage(null);
  };

  const presetLabel =
    PRESET_OPTIONS.find((p) => p.id === preset)?.label || "Archivio selettivo";

  const handleExportArchiveZip = async () => {
    if (matchingSubmissions.length === 0 && matchingSessions.length === 0) return;
    const fingerprintAtStart = selectionFingerprint;
    const subCountAtStart = matchingSubmissions.length;
    setExporting(true);
    setStatusMessage(null);
    try {
      const nowIso = new Date().toISOString();
      const dateTag = nowIso.slice(0, 10);
      const zip = new JSZip();

      const jsonPayload = buildArchiveJsonPayload(matchingSubmissions, {
        teacherEmail,
        presetLabel,
        exportedAtIso: nowIso,
      });
      zip.file(`archivio_consegne_${dateTag}.json`, jsonPayload);

      if (matchingSubmissions.length > 0) {
        const csvPayload = buildArchiveSummaryCsv(matchingSubmissions);
        zip.file(`riepilogo_voti_${dateTag}.csv`, csvPayload);
      }

      const readme = [
        `ARCHIVIO EDUCATIONAL ARCHITECT — ${dateTag}`,
        `Docente: ${teacherEmail || "N/D"}`,
        `Criterio: ${presetLabel}`,
        `Consegne archiviate: ${matchingSubmissions.length}`,
        `Sessioni chiuse incluse per pulizia: ${matchingSessions.length}`,
        "",
        "Contenuto del pacchetto:",
        `- archivio_consegne_${dateTag}.json: backup completo (re-importabile in futuro tramite 'Importa ricevute')`,
        `- riepilogo_voti_${dateTag}.csv: tabella voti pronta per Excel / Registro Elettronico`,
      ].join("\n");
      zip.file("README_archivio.txt", readme);

      const blob = await zip.generateAsync({ type: "blob" });
      if (!mountedRef.current) return;
      downloadBlobFile(blob, `educational_architect_archivio_${dateTag}.zip`, "application/zip", 1000);

      setExportedFingerprint(fingerprintAtStart);
      setStatusMessage({
        type: "success",
        text: `Archivio ZIP scaricato (${subCountAtStart} consegne). Ora puoi procedere alla pulizia del database attivo.`,
      });
    } catch (err: any) {
      if (mountedRef.current) {
        setStatusMessage({
          type: "error",
          text: err?.message || "Errore durante la creazione dell'archivio ZIP.",
        });
      }
    } finally {
      if (mountedRef.current) setExporting(false);
    }
  };

  const handleConfirmPurge = async () => {
    if (!hasExportedCurrentSelection || !confirmSavedZip) return;
    setPurging(true);
    setPurgeProgress({ done: 0, total: matchingSubmissions.length + matchingSessions.length });
    setStatusMessage(null);
    try {
      const result = await onPurgeArchived(
        matchingSubmissions.map((s) => s.id),
        matchingSessions.map((s) => s.pin),
        (done, total) => {
          if (mountedRef.current) setPurgeProgress({ done, total });
        }
      );
      if (!mountedRef.current) return;
      setConfirmSavedZip(false);
      setExportedFingerprint(null);
      setSelectedExamKeys(new Set());
      setStatusMessage({
        type: "success",
        text: `Pulizia completata: rimosse ${result.deletedSubmissions} consegne e ${result.deletedSessions} sessioni chiuse dal database attivo.`,
      });
    } catch (err: any) {
      if (mountedRef.current) {
        setStatusMessage({
          type: "error",
          text: err?.message || "Errore durante la rimozione dal database.",
        });
      }
    } finally {
      if (mountedRef.current) {
        setPurging(false);
        setPurgeProgress(null);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Archivia e pulisci database"
      onClick={() => {
        if (!purging && !exporting) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl max-w-2xl w-full p-5 sm:p-7 space-y-5 text-left text-slate-700 dark:text-[#C6D0DF] shadow-[0_24px_80px_rgba(0,0,0,0.65)] my-8 outline-none"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE2EC] dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3.5">
            <div className="p-2.5 bg-slate-100 dark:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-[#4338CA] dark:text-[#818CF8] rounded-xl shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight">
                Archivia e pulisci vecchie prove
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#8E9AAE] mt-0.5">
                Esporta prima un backup sicuro (JSON + CSV) e poi libera il database attivo per ridurre le letture Firestore.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={purging || exporting}
            onClick={onClose}
            className="p-2 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl transition-colors cursor-pointer disabled:opacity-40"
            aria-label="Chiudi modale archiviazione"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Selection */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-slate-600 dark:text-[#8E9AAE]">
            01 · Scegli cosa archiviare
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={purging || exporting}
                onClick={() => {
                  setPreset(opt.id);
                  setConfirmSavedZip(false);
                  setStatusMessage(null);
                }}
                className={`text-left p-3 rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
                  preset === opt.id
                    ? "bg-slate-100 dark:bg-[#1B222D] border-blue-500/40 text-slate-900 dark:text-[#F3F5F8]"
                    : "bg-slate-100 dark:bg-[#0C0F14] border-slate-200/80 dark:border-white/[0.06] text-slate-700 dark:text-[#C6D0DF] hover:border-white/[0.14]"
                }`}
              >
                <div className="text-xs font-bold">{opt.label}</div>
                <div className="text-[10px] text-slate-600 dark:text-[#8E9AAE] mt-0.5">{opt.hint}</div>
              </button>
            ))}
          </div>

          {preset === "custom_exams" && (
            <div className="max-h-44 overflow-y-auto bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 rounded-xl p-2.5 space-y-1.5">
              {examOptions.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-3">
                  Nessuna prova caricata nel registro.
                </p>
              ) : (
                examOptions.map((opt) => {
                  const checked = selectedExamKeys.has(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-center justify-between gap-2 p-2 rounded-lg cursor-pointer text-xs transition-colors ${
                        checked
                          ? "bg-blue-500/12 border border-blue-500/35 text-slate-900 dark:text-white"
                          : "hover:bg-slate-900/[0.04] dark:hover:bg-white/5 border border-transparent text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={purging || exporting}
                          onChange={() => toggleExamKey(opt.key)}
                          className="accent-blue-500 rounded cursor-pointer"
                        />
                        <span className="truncate font-semibold">{opt.title}</span>
                        {opt.pin && opt.pin !== "—" && opt.pin !== "-" && opt.pin !== "Senza PIN" && (
                          <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400 shrink-0">
                            PIN {opt.pin}
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 shrink-0">
                        {opt.count} consegne · {opt.latestDate}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          )}

          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50/90 dark:bg-[#0C0F14]/50 border border-slate-200/80 dark:border-white/5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSessions}
              disabled={purging || exporting}
              onChange={(e) => {
                setIncludeSessions(e.target.checked);
                setConfirmSavedZip(false);
              }}
              className="accent-blue-500 rounded cursor-pointer"
            />
            <span>
              Includi anche le sessioni scadute/chiuse corrispondenti (non tocca mai le sessioni attive)
            </span>
          </label>
        </div>

        {/* Impact Preview */}
        <div className="p-4 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-slate-900 dark:text-[#F3F5F8] tabular-nums">
              Elementi pronti per archiviazione:{" "}
              <span className="text-blue-700 dark:text-blue-400">{matchingSubmissions.length} consegne</span>
              {matchingSessions.length > 0 && (
                <>
                  {" "}
                  + <span className="text-[#4338CA] dark:text-[#818CF8]">{matchingSessions.length} sessioni chiuse</span>
                </>
              )}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE]">
              {matchingSubmissions.length > 0
                ? `Riduce fino a ~${matchingSubmissions.length} letture Firestore ad ogni sincronizzazione completa.`
                : "Nessuna consegna corrisponde al criterio selezionato."}
            </p>
          </div>
          <button
            type="button"
            disabled={
              exporting ||
              purging ||
              (matchingSubmissions.length === 0 && matchingSessions.length === 0)
            }
            onClick={() => void handleExportArchiveZip()}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
          >
            {exporting ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{exporting ? "Preparazione ZIP..." : "2. Scarica Archivio ZIP"}</span>
          </button>
        </div>

        {/* Step 3: Safe Cleanup */}
        <div
          className={`p-4 rounded-2xl border space-y-3 transition-opacity ${
            hasExportedCurrentSelection
              ? "bg-rose-50/80 dark:bg-rose-950/25 border-rose-500/35"
              : "bg-slate-50/80 dark:bg-[#0C0F14]/40 border-slate-200/80 dark:border-white/5 opacity-60"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-rose-800 dark:text-rose-200">
                3. Rimozione definitiva dal database attivo
              </p>
              <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {hasExportedCurrentSelection
                  ? "Backup ZIP verificato per questa selezione. Puoi ora rimuovere gli elementi archiviati dal Cloud."
                  : "Scarica prima l'archivio ZIP qui sopra per abilitare la rimozione in sicurezza."}
              </p>
            </div>
          </div>

          {hasExportedCurrentSelection && (
            <div className="space-y-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-rose-900 dark:text-rose-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmSavedZip}
                  disabled={purging}
                  onChange={(e) => setConfirmSavedZip(e.target.checked)}
                  className="accent-rose-500 rounded cursor-pointer"
                />
                <span>
                  Confermo di aver salvato il file ZIP e voglio rimuovere definitivamente questi{" "}
                  <b>{matchingSubmissions.length + matchingSessions.length}</b> elementi dal database attivo.
                </span>
              </label>

              <button
                type="button"
                disabled={!confirmSavedZip || purging}
                onClick={() => void handleConfirmPurge()}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40"
              >
                {purging ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      Rimozione in corso
                      {purgeProgress ? ` (${purgeProgress.done}/${purgeProgress.total})` : "..."}
                    </span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Rimuovi definitivamente dal Cloud</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {statusMessage && (
          <div
            role={statusMessage.type === "error" ? "alert" : "status"}
            aria-live={statusMessage.type === "error" ? "assertive" : "polite"}
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              statusMessage.type === "success"
                ? "bg-blue-50/90 dark:bg-blue-950/40 border-blue-500/35 text-blue-800 dark:text-blue-200"
                : "bg-rose-50/90 dark:bg-rose-950/40 border-rose-500/35 text-rose-800 dark:text-rose-200"
            }`}
          >
            {statusMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}
      </div>
    </div>
  );
};
