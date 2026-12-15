import { ShieldCheck, ArrowRight } from "lucide-react";

export function PrivacyBannerBox({ onOpenModal }: { onOpenModal: () => void }) {
  return (
    <button
      type="button"
      id="privacy-gdpr-banner"
      onClick={onOpenModal}
      className="w-full bg-white dark:bg-[#111622] hover:bg-slate-100 dark:hover:bg-[#161D2C] border border-slate-200 dark:border-white/[0.08] hover:border-emerald-500/35 p-5 rounded-2xl text-left transition-colors duration-200 cursor-pointer group"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-[#9A6B20] dark:text-[#D4A55A] font-medium">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>D.M. 215/2026</span>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>GDPR</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>AI Act</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Garante 787/2026</span>
          </div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
            Privacy by Design e controllo esclusivo docente
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Pseudonimizzazione (<span className="text-slate-700 dark:text-slate-300 font-mono">STU-XXXXXX</span>), filtro anti-PII, microfono disattivato a livello di piattaforma, Correzione in Cieco e modalità opzionale{" "}
            <strong className="text-slate-800 dark:text-slate-200 font-medium">Senza IA sulle domande aperte</strong>.
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-1 text-emerald-700 dark:text-emerald-400 text-xs font-medium shrink-0 mt-0.5 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
          <span>Dettagli</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </div>
      </div>
    </button>
  );
}
