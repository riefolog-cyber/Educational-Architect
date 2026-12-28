import React from "react";
import { FileText, Trash2, Link2, Loader2, ClipboardPaste } from "lucide-react";

export interface GoogleFormsAdvancedSourcesProps {
  mode: "script" | "csv";
  error: string | null;
  scriptUrl: string;
  onChangeScriptUrl: (value: string) => void;
  onScriptRead: () => void;
  loadingScript: boolean;
  busy: boolean;
  imageBusy: boolean;
  rawText: string;
  fileName: string | null;
  onChangeRawText: (value: string) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onResetAll: () => void;
}

const GoogleFormsAdvancedSources: React.FC<GoogleFormsAdvancedSourcesProps> = ({
  mode,
  error,
  scriptUrl,
  onChangeScriptUrl,
  onScriptRead,
  loadingScript,
  busy,
  imageBusy,
  rawText,
  fileName,
  onChangeRawText,
  onFileChange,
  onResetAll,
}) => {
  if (mode === "script") {
    return (
      <div className="mt-2 space-y-2.5">
        <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
          Con lo script <code className="mx-0.5">google-forms-export.gs</code> di questo progetto distribuito come App Web,
          l&apos;app legge domande <b className="text-slate-700 dark:text-slate-300">e risposte corrette</b> in una volta sola: anche di moduli privati
          (nessuna condivisione a “Chiunque abbia il link”) e con i punteggi del Quiz Google.
        </p>
        <ol className="list-decimal pl-5 space-y-0.5 text-[10px] text-slate-600 dark:text-slate-400">
          <li>In Google Moduli: ⋮ → <b className="text-slate-700 dark:text-slate-300">Editor di script</b> → incolla <code>google-forms-export.gs</code>.</li>
          <li><b className="text-slate-700 dark:text-slate-300">Distribuisci → Nuova distribuzione → Applicazione Web</b>: “Esegui come me”, “Chiunque”, Distribuisci.</li>
          <li>Copia qui l&apos;<b className="text-slate-700 dark:text-slate-300">URL /exec</b> che ti fornisce e premi <b className="text-slate-700 dark:text-slate-300">Leggi dallo script</b>.</li>
        </ol>
        <p className="text-[10px] text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
          Se hai già distribuito lo script in passato, dopo aver incollato il codice serve
          <b className="text-amber-900 dark:text-amber-100"> Distribuisci → Gestisci distribuzioni → ✏️ → “Nuova versione”</b>:
          salvare il codice non aggiorna l&apos;URL /exec, che continua a eseguire la versione vecchia (senza doGet).
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            aria-label="URL web app Google Apps Script per esportazione modulo"
            aria-invalid={Boolean(error && scriptUrl.trim())}
            aria-describedby={error ? "gforms-import-error" : "gforms-script-help"}
            value={scriptUrl}
            onChange={(e) => onChangeScriptUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onScriptRead();
              }
            }}
            placeholder="https://script.google.com/macros/s/…/exec"
            className="flex-1 px-3 py-2 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-800 dark:text-slate-200 text-[11px] font-mono outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={onScriptRead}
            disabled={busy || !scriptUrl.trim()}
            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
          >
            {loadingScript ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
            {loadingScript ? "Leggo…" : "Leggi dallo script"}
          </button>
        </div>
        <p id="gforms-script-help" className="text-[10px] text-slate-500">
          L&apos;URL si riusa per tutti i tuoi moduli: è l&apos;app a passare l&apos;ID del modulo allo script. L&apos;URL deve terminare con <code>/exec</code> o <code>/dev</code>.
          Una volta riusata una lettura, l&apos;URL viene <b>memorizzato nel browser</b> e ti si ripropone già compilato.
        </p>
        <p className="text-[10px] text-slate-500 leading-relaxed">
          <b className="text-slate-700 dark:text-slate-300">Immagini:</b> le figure aggiunte come elemento a sé (icona immagine
          della barra laterale) arrivano da sole, agganciate alla domanda che le segue. Le immagini messe
          <i>dentro</i> una domanda non sono leggibili da Apps Script: dopo la lettura, allega il file con il
          pulsante <b className="text-slate-700 dark:text-slate-300">Immagine</b> accanto alla domanda nel riepilogo.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-3">
      <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
        Usa il CSV solo se il modulo non è pubblico o se lo script ti serve comunque: colonne
        <code className="mx-1">Tipo</code>, <code className="mx-1">Sezione</code>,
        <code className="mx-1">Domanda</code>, <code className="mx-1">Opzione A</code>…<code className="mx-1">H</code>,
        <code className="mx-1">Corretta</code>, <code className="mx-1">Punti</code>, <code className="mx-1">Criteri</code>.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="uppercase font-bold text-slate-500 text-[10px]">Contenuto del file</label>
        <div className="flex items-center gap-2 flex-wrap">
          <label className="cursor-pointer text-[11px] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            Carica CSV / TXT
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/plain,text/csv"
              onChange={onFileChange}
              className="hidden"
            />
          </label>
          {(rawText.trim() || fileName) && (
            <button
              type="button"
              onClick={onResetAll}
              disabled={busy || imageBusy}
              className="text-[11px] text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Svuota
            </button>
          )}
        </div>
      </div>

      {fileName && <p className="text-[10px] font-mono text-slate-600 dark:text-slate-400">File caricato: {fileName}</p>}

      <textarea
        aria-label="Contenuto CSV o JSON da importare da Google Moduli"
        aria-invalid={Boolean(error && rawText.trim())}
        aria-describedby={error ? "gforms-import-error" : undefined}
        value={rawText}
        onChange={(e) => onChangeRawText(e.target.value)}
        placeholder={"Il contenuto del CSV comparirà qui dopo il caricamento."}
        className="w-full min-h-[110px] p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-800 dark:text-slate-200 text-[11px] font-mono outline-none focus:border-blue-500"
      />

      <p className="text-[10px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
        <ClipboardPaste className="w-3 h-3 shrink-0 mt-0.5" />
        Lo script è in sola lettura sul modulo e non richiede permessi all&apos;istituto.
      </p>
    </div>
  );
};

export default GoogleFormsAdvancedSources;
