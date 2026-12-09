import { useEffect, useRef } from "react";
import {
  ShieldCheck,
  Lock,
  ArrowRight,
  CheckCircle2,
  X,
  Cpu,
  GraduationCap,
  Scale,
  Volume2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface PrivacyInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PrivacyInfoModal({ isOpen, onClose }: PrivacyInfoModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
      <div 
        id="privacy-modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Informativa privacy e correzione in cieco"
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#06090F]/85 backdrop-blur-sm overflow-y-auto"
      >
        <motion.div
          id="privacy-modal-card"
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#111622] border border-white/[0.1] w-full max-w-2xl rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden my-auto max-h-[90vh] flex flex-col text-left"
        >
          {/* Header */}
          <div className="bg-[#0B0F17] p-5 sm:p-6 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 rounded-xl shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-emerald-400">
                    D.M. 215/2026 · GDPR · AI Act · Garante n. 787/2026
                  </span>
                  <span className="text-[#6F7B91] text-xs" aria-hidden="true">·</span>
                  <span className="text-[11px] font-mono font-semibold text-[#D4A55A]">
                    Human-in-the-Loop &amp; Blind Grading
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-display font-bold text-[#F3F5F8] mt-1 tracking-tight">
                  Conformità D.M. 215/2026, Privacy by Design &amp; Controllo Docente
                </h3>
              </div>
            </div>
            <button
              type="button"
              id="close-privacy-modal-btn"
              onClick={onClose}
              className="p-2 text-[#8E9AAE] hover:text-[#F3F5F8] bg-[#161D2C] hover:bg-[#1C2538] border border-white/[0.08] rounded-xl transition-colors cursor-pointer shrink-0"
              aria-label="Chiudi finestra privacy"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body Scrollable Area */}
          <div className="p-5 sm:p-7 space-y-6 overflow-y-auto text-xs sm:text-sm text-slate-300 leading-relaxed">
            
            {/* Intro statement */}
            <div className="bg-teal-500/5 border border-teal-500/20 rounded-2xl p-4 sm:p-4.5 space-y-2">
              <p className="font-semibold text-teal-300 flex items-center gap-2 text-xs sm:text-sm">
                <Lock className="w-4 h-4 shrink-0" />
                Separazione netta tra Identità Anagrafica e Contenuto Didattico
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                In coerenza con il <b>D.M. n. 215 del 6 novembre 2026</b> (Linee guida MIM per l&apos;introduzione dell&apos;IA nelle Istituzioni scolastiche), il <b>Parere del Garante n. 787 del 20 ottobre 2026</b>, il <b>GDPR (Reg. UE 2016/679, Artt. 5 e 25 — Privacy by Design)</b> e il <b>Regolamento (UE) 2024/1689 (AI Act)</b>, l&apos;applicazione isola l&apos;anagrafica verso i prompt IA tramite codice pseudonimo <b>STU-XXXXXX</b>, offre una <b>Modalità Pseudonimizzazione a due domini</b> opzionale per classe (zero nomi/email nel cloud con chiave cifrata solo sul PC docente), applica un filtro automatico anti-PII, blocca il microfono a livello di piattaforma (<code className="text-teal-300">microphone=()</code>), attiva la <b>Correzione in Cieco</b> di default e consente al docente di disabilitare del tutto la valutazione IA sulle domande aperte.
              </p>
            </div>

            {/* Visual Step-by-Step Flow */}
            <div className="space-y-3">
              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                Flusso Operativo e Architettura Dati
              </h4>

              <div className="space-y-2.5">
                {/* Step 1 */}
                <div className="p-3.5 bg-slate-950/60 border border-white/5 rounded-2xl flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                    1
                  </div>
                  <div>
                    <p className="font-bold text-white text-xs sm:text-sm">Studente Autenticato (Workspace o Accesso Diretto)</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      L'alunno accede con il proprio account scolastico (Google Workspace for Education) oppure tramite Accesso Diretto d&apos;aula verificato con Nome/Cognome/Email, e su PC condiviso può azzerare ogni dato locale al termine della prova.
                    </p>
                  </div>
                </div>

                {/* Step 2 (Arrow) */}
                <div className="flex justify-center text-teal-400/60">
                  <ArrowRight className="w-4 h-4 rotate-90" />
                </div>

                {/* Step 2 */}
                <div className="p-3.5 bg-slate-950/60 border border-white/5 rounded-2xl flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                    2
                  </div>
                  <div>
                    <p className="font-bold text-white text-xs sm:text-sm">Pseudonimizzazione (STU-XXXXXX) &amp; Filtro Automatico PII</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      L'identità reale resta confinata nel registro scolastico Firestore. Prima dell'invio al server e all'IA, l'utenza viene sostituita da un codice pseudonimo univoco (es. <code className="text-teal-300">STU-7K4M9P</code>) e un filtro automatico oscura eventuali email, numeri di telefono, codici fiscali o nomi propri scritti per errore nelle risposte aperte.
                    </p>
                  </div>
                </div>

                {/* Step 3 (Arrow) */}
                <div className="flex justify-center text-teal-400/60">
                  <ArrowRight className="w-4 h-4 rotate-90" />
                </div>

                {/* Step 3 */}
                <div className="p-3.5 bg-amber-500/5 border border-amber-500/20 rounded-2xl flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                    3
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-amber-300 text-xs sm:text-sm">Motore di IA Generativa</p>
                      <span className="text-[9px] font-mono bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                        Zero Dati Personali
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      L'IA riceve <b>esclusivamente</b>: Traccia del quesito + Risposta didattica depurata (senza dati personali nei prompt) + Griglia/Rubrica del docente. Nessun dato biometrico, emotivo o anagrafico viene mai elaborato.
                    </p>
                  </div>
                </div>

                {/* Step 4 (Arrow) */}
                <div className="flex justify-center text-teal-400/60">
                  <ArrowRight className="w-4 h-4 rotate-90" />
                </div>

                {/* Step 4 */}
                <div className="p-3.5 bg-slate-950/60 border border-white/5 rounded-2xl flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-[#D4A55A]/12 border border-[#D4A55A]/30 text-[#E6C282] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                    4
                  </div>
                  <div>
                    <p className="font-bold text-white text-xs sm:text-sm">Ricezione Feedback & Ricollegamento</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Il server riceve l'analisi e la proposta di voto e la associa in modo protetto al fascicolo dello studente solo all'interno del pannello riservato del docente.
                    </p>
                  </div>
                </div>

                {/* Step 5 (Arrow) */}
                <div className="flex justify-center text-teal-400/60">
                  <ArrowRight className="w-4 h-4 rotate-90" />
                </div>

                {/* Step 5 */}
                <div className="p-3.5 bg-emerald-500/5 border border-emerald-500/20 rounded-2xl flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                    5
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-emerald-400 text-xs sm:text-sm">Docente (Human-in-the-Loop)</p>
                      <span className="text-[9px] font-mono bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                        Blind Grading di Default
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      La dashboard docente apre le consegne in <b>Correzione in Cieco</b> attiva di default (<code className="text-emerald-300">Studente STU-7K4M9P</code>) per valutare senza pregiudizi; il docente mostra i nomi reali solo al momento della verbalizzazione ufficiale del voto.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* 3 Key Pillars */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-white/5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-teal-400 font-bold text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Pseudonimo STU-XXXXXX</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-normal">
                  Art. 5 GDPR &amp; Parere Garante 787/2026: verso server e coda IA viaggiano solo codici pseudonimi e mai nomi o email.
                </p>
              </div>

              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-white/5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-300 font-bold text-xs">
                  <Scale className="w-3.5 h-3.5" />
                  <span>Filtro PII &amp; Blind Grading</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-normal">
                  Oscuramento automatico dei dati personali nei testi liberi prima dell'invio all'IA e revisione cieca predefinita per il docente.
                </p>
              </div>

              <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-white/5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs">
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Controllo Docente &amp; Opzione Senza IA</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-normal">
                  Ogni eventuale proposta IA è una bozza non vincolante che richiede convalida umana; il docente può inoltre disattivare l&apos;IA sulle domande aperte (solo calcolo oggettivo + correzione manuale).
                </p>
              </div>
            </div>

            {/* Voice Accessibility Privacy Disclosure (Read-Aloud only, zero microphone) */}
            <div className="p-4 bg-cyan-500/5 border border-cyan-500/20 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold font-mono text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  Accessibilità Vocale (Solo Lettura Domande)
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/25">
                  Zero Microfono · Zero Voce Alunni
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-300 leading-relaxed">
                <div className="bg-slate-950/60 p-3 rounded-xl border border-white/5">
                  <p className="font-bold text-cyan-200 text-[11px] flex items-center gap-1.5 mb-1">
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    Lettura Vocale HD delle Domande
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Opzionale e attivabile dal docente per la singola sessione: viene sintetizzato <b>solo il testo anonimo della domanda</b>, senza alcun dato dello studente.
                  </p>
                </div>
                <div className="bg-slate-950/60 p-3 rounded-xl border border-white/5">
                  <p className="font-bold text-emerald-300 text-[11px] flex items-center gap-1.5 mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    Nessuna Registrazione Vocale Studenti
                  </p>
                  <p className="text-[11px] text-slate-400">
                    L&apos;accesso al microfono è bloccato a livello di piattaforma (<code className="text-emerald-300">microphone=()</code>): la voce degli studenti <b>non viene mai acquisita, trascritta né inviata</b> a servizi esterni.
                  </p>
                </div>
              </div>
            </div>

            {/* Architectural & Institutional Adoption Distinction (D.M. 215/2026) */}
            <div className="p-4 bg-slate-950/90 border border-slate-700/60 rounded-2xl space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold font-mono text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-teal-400" />
                  Perimetro d&apos;Uso: Sperimentazione Docente vs Adozione d&apos;Istituto
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-slate-400 border border-white/10">
                  D.M. 215/2026 · Governance
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-300 leading-relaxed">
                <div className="bg-slate-900/70 p-3 rounded-xl border border-white/5 space-y-1">
                  <p className="font-bold text-amber-200 text-[11px]">
                    1. Uso individuale / Sperimentazione docente
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Indicato per test didattici e verifica della piattaforma in autonomia. Il docente può attivare per ciascuna sessione la modalità <b>Valutazione senza IA (Aperte solo Docente)</b> evitando qualsiasi invio di elaborati a modelli generativi.
                  </p>
                </div>
                <div className="bg-slate-900/70 p-3 rounded-xl border border-white/5 space-y-1">
                  <p className="font-bold text-teal-300 text-[11px]">
                    2. Adozione ufficiale su istanza della Scuola
                  </p>
                  <p className="text-[11px] text-slate-400">
                    L&apos;uso strutturale con classi reali richiede gli adempimenti del Titolare (Istituzione Scolastica): nomina Responsabile / <b>DPA (Art. 28 GDPR)</b>, <b>DPIA (Art. 35)</b>, autorizzazione del Dirigente Scolastico, informativa a famiglie/alunni, formazione e registrazione sulla <b>Piattaforma Unica del MIM</b>.
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                L&apos;applicazione agisce come <b>scudo server proxy protetto</b>: le chiavi API e le chiavi delle risposte restano lato server, mentre nessun dato anagrafico viene mai trasmesso ai prompt di valutazione.
              </p>
            </div>

          </div>

          {/* Footer */}
          <div className="bg-[#0B0F17] p-4 sm:p-5 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
            <p className="text-[11px] text-[#6F7B91] font-mono text-center sm:text-left">
              D.M. 215/2026 &bull; GDPR (UE 2016/679) &bull; AI Act &bull; Garante n. 787/2026
            </p>
            <button
              type="button"
              id="privacy-modal-confirm-btn"
              onClick={onClose}
              className="w-full sm:w-auto px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold text-xs rounded-xl transition-colors cursor-pointer"
            >
              Ho capito
            </button>
          </div>
        </motion.div>
      </div>
      )}
    </AnimatePresence>
  );
}

export function PrivacyBannerBox({ onOpenModal }: { onOpenModal: () => void }) {
  return (
    <button
      type="button"
      id="privacy-gdpr-banner"
      onClick={onOpenModal}
      className="w-full bg-[#111622] hover:bg-[#161D2C] border border-white/[0.08] hover:border-emerald-500/35 p-5 rounded-2xl text-left transition-colors duration-200 cursor-pointer group"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-[#D4A55A] font-medium">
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
          <h3 className="font-display text-base font-semibold text-white group-hover:text-emerald-300 transition-colors">
            Privacy by Design e controllo esclusivo docente
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Pseudonimizzazione (<span className="text-slate-300 font-mono">STU-XXXXXX</span>), filtro anti-PII, microfono disattivato a livello di piattaforma, Correzione in Cieco e modalità opzionale{" "}
            <strong className="text-slate-200 font-medium">Senza IA sulle domande aperte</strong>.
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-1 text-emerald-400 text-xs font-medium shrink-0 mt-0.5 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
          <span>Dettagli</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </div>
      </div>
    </button>
  );
}
