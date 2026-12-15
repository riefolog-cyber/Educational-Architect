import React, { useState } from "react";
import {
  KeyRound,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";

interface ZeroPiiGuideCardProps {
  onSelectZeroPiiTab?: () => void;
  showQuickTryButton?: boolean;
}

export const ZeroPiiGuideCard: React.FC<ZeroPiiGuideCardProps> = ({
  onSelectZeroPiiTab,
  showQuickTryButton = true,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="ea-surface rounded-2xl text-left overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full p-5 flex items-start justify-between gap-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer text-left"
        aria-expanded={expanded}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>Modalità Pseudonimizzazione</span>
            </span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span>Opzionale per classe</span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span>Guida operativa</span>
          </div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Pseudonimizzazione pura a due domini
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            La modalità classica resta pienamente attiva. Se vuoi sperimentare in una classe l&apos;accesso con solo codice anonimo (zero nomi o email nel cloud, D.M. 215/2026), apri i tre passaggi operativi.
          </p>
        </div>
        <span className="mt-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-4 border-t border-[#E2DFD6] dark:border-white/[0.08] space-y-5 text-xs text-slate-700 dark:text-slate-300 animate-fadeIn">
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <strong className="text-slate-900 dark:text-white">Convivenza delle due modalità:</strong> continui a usare normalmente Nome/Email o Google per tutte le classi e attivi la spunta{" "}
            <strong className="text-emerald-700 dark:text-emerald-300">Modalità Pseudonimizzazione</strong> solo sulle singole sessioni in cui vuoi provarla.
          </p>

          <div className="space-y-4 divide-y divide-[#E2DFD6] dark:divide-white/[0.06]">
            {/* Step 01 */}
            <div className="space-y-1.5">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                01. Prima della verifica — solo sul PC del docente
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                In Dashboard Docente apri <strong className="text-slate-900 dark:text-slate-200">Registri Pseudonimizzazione</strong> e incolla l&apos;elenco della classe. Il browser genera i codici (es.{" "}
                <code className="font-mono text-emerald-700 dark:text-emerald-300">3B-01</code>, <code className="font-mono text-emerald-700 dark:text-emerald-300">3B-02</code>) senza inviare nulla al server: scarichi il{" "}
                <strong className="text-slate-900 dark:text-slate-200">file chiave cifrato</strong> (<code className="font-mono text-slate-800 dark:text-slate-200">.zeropii.json</code>) e i{" "}
                <strong className="text-slate-900 dark:text-slate-200">talloncini A4</strong> da distribuire in classe.
              </p>
            </div>

            {/* Step 02 */}
            <div className="pt-4 space-y-1.5">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                02. In classe — solo codice anonimo e PIN
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Attivi la verifica con la spunta <strong className="text-slate-900 dark:text-slate-200">Modalità Pseudonimizzazione</strong> e proietti il PIN alla LIM. Gli studenti entrano nella scheda{" "}
                <strong className="text-emerald-700 dark:text-emerald-300">Pseudonimizzazione</strong> con il proprio codice e il PIN: nessun login Google, nessun nome, nessuna email.
              </p>
            </div>

            {/* Step 03 */}
            <div className="pt-4 space-y-1.5">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                03. Correzione, PDF e registro — decodifica solo sul tuo schermo
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Nel cloud restano solo codici, risposte e voti. Caricando il file <code className="font-mono text-slate-800 dark:text-slate-200">.zeropii.json</code> in Dashboard, i nomi vengono ricomposti solo nel tuo browser per Monitor Live, PDF e CSV. Se un alunno sbaglia a digitare il codice, lo correggi con un clic dal dettaglio consegna.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2DFD6] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Principio di minimizzazione · GDPR &amp; D.M. 215/2026</span>
            </span>
            {showQuickTryButton && onSelectZeroPiiTab && (
              <button
                type="button"
                onClick={onSelectZeroPiiTab}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-[#04140E] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Prova accesso Pseudonimizzazione</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ZeroPiiGuideCard;
