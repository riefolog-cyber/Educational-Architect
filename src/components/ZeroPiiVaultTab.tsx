import React, { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import {
  ZeroPiiClassRoster,
  decryptZeroPiiVault,
  encryptZeroPiiVault,
  sortZeroPiiRostersByClass,
} from "../utils/zeroPiiRoster";

interface ZeroPiiVaultTabProps {
  rosters: ZeroPiiClassRoster[];
  totalStudents: number;
  onChangeRosters: (next: ZeroPiiClassRoster[]) => void;
  onSelectRosterId: (id: string) => void;
  onVaultSaved: () => void;
  onStatusMsg: (next: { type: "ok" | "err"; text: string } | null) => void;
  triggerDownload: (content: string, filename: string, mimeType: string) => void;
  statusMsgId?: string;
}

const ZeroPiiVaultTab: React.FC<ZeroPiiVaultTabProps> = ({
  rosters,
  totalStudents,
  onChangeRosters,
  onSelectRosterId,
  onVaultSaved,
  onStatusMsg,
  triggerDownload,
  statusMsgId,
}) => {
  const [exportPass, setExportPass] = useState("");
  const [exportPassConfirm, setExportPassConfirm] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportFieldError, setExportFieldError] = useState<"pass" | "confirm" | null>(null);

  const [importFileText, setImportFileText] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [importPass, setImportPass] = useState("");
  const [importing, setImporting] = useState(false);
  const [importFieldError, setImportFieldError] = useState<"file" | "pass" | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportVault = async (e: React.FormEvent) => {
    e.preventDefault();
    onStatusMsg(null);
    setExportFieldError(null);
    if (rosters.length === 0) {
      onStatusMsg({ type: "err", text: "Crea prima almeno una classe con codici anonimi." });
      return;
    }
    if (exportPass.length < 6) {
      setExportFieldError("pass");
      onStatusMsg({ type: "err", text: "La password locale deve avere almeno 6 caratteri." });
      return;
    }
    if (exportPass !== exportPassConfirm) {
      setExportFieldError("confirm");
      onStatusMsg({ type: "err", text: "Le due password non coincidono." });
      return;
    }
    setExporting(true);
    try {
      const encryptedJson = await encryptZeroPiiVault(rosters, exportPass);
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerDownload(
        encryptedJson,
        `chiave_zeropii_${dateStamp}.zeropii.json`,
        "application/json;charset=utf-8"
      );
      setExportPass("");
      setExportPassConfirm("");
      onVaultSaved();
      onStatusMsg({
        type: "ok",
        text: "File chiave cifrato AES-256-GCM scaricato! Custodiscilo sul tuo PC o Drive d'istituto: nessun dato è stato inviato al cloud.",
      });
    } catch (err: any) {
      onStatusMsg({ type: "err", text: err?.message || "Errore durante la cifratura del file chiave." });
    } finally {
      setExporting(false);
    }
  };

  const handleImportFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFieldError(null);
    if (file.size > 2 * 1024 * 1024) {
      setImportFileName("");
      setImportFileText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setImportFieldError("file");
      onStatusMsg({
        type: "err",
        text: "Il file selezionato supera 2 MB e non sembra un file chiave .zeropii.json valido.",
      });
      return;
    }
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setImportFileText(String(reader.result || ""));
      onStatusMsg(null);
    };
    reader.onerror = () => {
      setImportFileText("");
      setImportFieldError("file");
      onStatusMsg({
        type: "err",
        text: "Impossibile leggere il file selezionato. Riprova o verifica i permessi del file.",
      });
    };
    reader.readAsText(file);
  };

  const handleImportVault = async (e: React.FormEvent) => {
    e.preventDefault();
    onStatusMsg(null);
    setImportFieldError(null);
    if (!importFileText) {
      setImportFieldError("file");
      onStatusMsg({ type: "err", text: "Seleziona prima un file .zeropii.json dal tuo computer." });
      return;
    }
    if (!importPass) {
      setImportFieldError("pass");
      onStatusMsg({ type: "err", text: "Inserisci la password con cui avevi cifrato il file." });
      return;
    }
    setImporting(true);
    try {
      const payload = await decryptZeroPiiVault(importFileText, importPass);
      const sortedLoaded = sortZeroPiiRostersByClass(payload.rosters);
      onChangeRosters(sortedLoaded);
      if (sortedLoaded[0]?.id) {
        onSelectRosterId(sortedLoaded[0].id);
      }
      setImportPass("");
      setImportFileText("");
      setImportFileName("");
      onVaultSaved();
      if (fileInputRef.current) fileInputRef.current.value = "";
      const count = payload.rosters.reduce((acc, r) => acc + (r.entries?.length || 0), 0);
      onStatusMsg({
        type: "ok",
        text: `Chiave locale sbloccata! ${payload.rosters.length} classi (${count} alunni) decodificati SOLO sul tuo browser.`,
      });
    } catch (err: any) {
      setImportFieldError("pass");
      onStatusMsg({ type: "err", text: err?.message || "Impossibile decifrare il file chiave." });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Export Encrypted Vault */}
      <form
        onSubmit={handleExportVault}
        className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] space-y-3"
      >
        <div className="flex items-center gap-2 text-[#4338CA] dark:text-[#818CF8] font-bold text-xs uppercase tracking-wider">
          <Download className="w-4 h-4" />
          <span>Salva File Chiave Cifrato</span>
        </div>
        <p id="zeropii-vault-export-help" className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
          Esporta tutte le classi create ({rosters.length} classi, {totalStudents} studenti) in un file <b className="text-slate-700 dark:text-[#C6D0DF]">AES-256-GCM</b> protetto da password. Conservalo sul tuo PC o Drive scolastico.
        </p>
        <div className="space-y-2">
          <input
            type="password"
            aria-label="Password locale per cifrare il file chiave"
            aria-invalid={exportFieldError === "pass" ? "true" : undefined}
            aria-describedby={exportFieldError === "pass" && statusMsgId ? statusMsgId : "zeropii-vault-export-help"}
            value={exportPass}
            onChange={(e) => {
              setExportPass(e.target.value);
              if (exportFieldError === "pass") setExportFieldError(null);
            }}
            placeholder="Password locale (min. 6 caratteri)"
            className={`w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none ${
              exportFieldError === "pass"
                ? "border-rose-500/70 ring-1 ring-rose-500/30"
                : "border-[#DCE2EC] dark:border-white/[0.08]"
            }`}
          />
          <input
            type="password"
            aria-label="Conferma password per file chiave"
            aria-invalid={exportFieldError === "confirm" ? "true" : undefined}
            aria-describedby={exportFieldError === "confirm" && statusMsgId ? statusMsgId : "zeropii-vault-export-help"}
            value={exportPassConfirm}
            onChange={(e) => {
              setExportPassConfirm(e.target.value);
              if (exportFieldError === "confirm") setExportFieldError(null);
            }}
            placeholder="Conferma password"
            className={`w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none ${
              exportFieldError === "confirm"
                ? "border-rose-500/70 ring-1 ring-rose-500/30"
                : "border-[#DCE2EC] dark:border-white/[0.08]"
            }`}
          />
        </div>
        <button
          type="submit"
          disabled={exporting || rosters.length === 0}
          className="w-full py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-40 text-white font-bold text-xs transition-colors cursor-pointer"
        >
          {exporting ? "Cifratura in corso..." : "Scarica File .zeropii.json"}
        </button>
      </form>

      {/* Import Encrypted Vault */}
      <form
        onSubmit={handleImportVault}
        className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/25 space-y-3"
      >
        <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-xs uppercase tracking-wider">
          <Upload className="w-4 h-4" />
          <span>Carica File Chiave dal PC</span>
        </div>
        <p id="zeropii-vault-import-help" className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
          Carica il tuo file <code className="font-mono text-slate-700 dark:text-[#C6D0DF]">.zeropii.json</code> per decodificare automaticamente i nomi degli alunni nel Monitor Live, nelle Consegne, nei PDF e nel CSV per il registro.
        </p>
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            aria-label="Seleziona file chiave Zero-PII da importare"
            aria-invalid={importFieldError === "file" ? "true" : undefined}
            aria-describedby={importFieldError === "file" && statusMsgId ? statusMsgId : "zeropii-vault-import-help"}
            accept=".json,.zeropii.json,application/json"
            onChange={handleImportFileSelect}
            className="block w-full text-[11px] text-slate-700 dark:text-[#C6D0DF] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#161D2C] file:text-blue-300 hover:file:bg-[#242D3B] cursor-pointer"
          />
          {importFileName && (
            <p className="text-[10px] text-blue-700 dark:text-blue-300 font-mono truncate">File: {importFileName}</p>
          )}
          <input
            type="password"
            aria-label="Password per decifrare il file chiave importato"
            aria-invalid={importFieldError === "pass" ? "true" : undefined}
            aria-describedby={importFieldError === "pass" && statusMsgId ? statusMsgId : "zeropii-vault-import-help"}
            value={importPass}
            onChange={(e) => {
              setImportPass(e.target.value);
              if (importFieldError === "pass") setImportFieldError(null);
            }}
            placeholder="Password del file chiave"
            className={`w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none ${
              importFieldError === "pass"
                ? "border-rose-500/70 ring-1 ring-rose-500/30"
                : "border-[#DCE2EC] dark:border-white/[0.08]"
            }`}
          />
        </div>
        <button
          type="submit"
          disabled={importing || !importFileText}
          className="w-full py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-40 text-white font-bold text-xs transition-colors cursor-pointer"
        >
          {importing ? "Decifratura in corso..." : "Sblocca Nomi Solo in Locale"}
        </button>
      </form>
    </div>
  );
};

export default ZeroPiiVaultTab;
