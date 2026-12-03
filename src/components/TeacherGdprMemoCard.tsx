import React, { useState } from "react";
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";

export const TeacherGdprMemoCard: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-label="Promemoria futuro upgrade pseudonimizzazione GDPR"
      className="mt-8 bg-slate-900/45 border border-white/10 rounded-2xl overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-200 truncate">
              Promemoria futuro upgrade · Pseudonimizzazione GDPR pura (Zero-PII nel Cloud)
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              Nota tecnica di progetto non ancora attiva nel codice — apri per consultare il flusso previsto.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] font-mono uppercase tracking-wide text-amber-300/90 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-md">
            Solo nota · Futuro upgrade
          </span>
          {open ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </div>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-3 text-xs text-slate-300 leading-relaxed">
          <p className="text-[11px] text-slate-400">
            <strong className="text-slate-200">Stato attuale:</strong> l&apos;IA riceve già solo risposte ripulite senza nome/email, mentre il database cloud salva ancora anagrafica e codice nello stesso record. Per la pseudonimizzazione in senso stretto (art. 4 n. 5 GDPR), la tabella <span className="font-mono text-teal-300">codice ↔ studente</span> dovrà restare separata dal cloud.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-slate-950/60 border border-white/10 rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-bold text-teal-300">
                1. Prima della verifica (una volta l&apos;anno per classe)
              </p>
              <p className="text-[11px] text-slate-300">
                Carichi l&apos;elenco alunni <strong>solo in locale nel browser</strong> (mai inviato al cloud). L&apos;app genera codici casuali di 6 caratteri (es. <span className="font-mono text-white">K7M-4P</span>), fa scaricare un <strong>file chiave</strong> locale e i bigliettini stampabili da distribuire.
              </p>
            </div>

            <div className="bg-slate-950/60 border border-white/10 rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-bold text-teal-300">
                2. Durante la verifica in aula
              </p>
              <p className="text-[11px] text-slate-300">
                Lo studente non usa login Google e non digita nome o email: entra solo con <strong>PIN + codice personale</strong>. In cloud e verso l&apos;IA viaggiano solo codice e risposte. Sul PC docente con file chiave caricato, il monitor live traduce localmente i codici nei nomi reali.
              </p>
            </div>

            <div className="bg-slate-950/60 border border-white/10 rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-bold text-teal-300">
                3. Dopo la verifica (correzione, CSV e PDF)
              </p>
              <p className="text-[11px] text-slate-300">
                Sul dispositivo con il file chiave caricato vedi i nomi veri, correggi, esporti il CSV per il registro e scarichi i PDF nominativi (traduzione solo in memoria locale). Da un altro PC senza file chiave compaiono solo i codici.
              </p>
            </div>

            <div className="bg-slate-950/60 border border-white/10 rounded-xl p-3 space-y-1">
              <p className="text-[11px] font-bold text-amber-300">
                4. Aspetti operativi da valutare prima dell&apos;adozione
              </p>
              <p className="text-[11px] text-slate-300">
                Gestione codici dimenticati, prevenzione scambi tramite codici casuali (non progressivi), consultazione esiti con PIN + codice e custodia sicura del file chiave. Alternativa organizzativa: copertura del progetto cloud con <strong>DPA scolastico</strong> e nomina art. 28 GDPR.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
