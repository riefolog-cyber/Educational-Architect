import React, { useEffect, useRef } from "react";
import { HelpCircle, X } from "lucide-react";

export interface TeacherAccessHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TeacherAccessHelpModal: React.FC<TeacherAccessHelpModalProps> = ({
  isOpen,
  onClose,
}) => {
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

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chiarimenti tecnici accesso studenti"
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/50 dark:bg-[#06090F]/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.1] w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-fadeIn"
      >
        <div className="flex justify-between items-center bg-slate-100 dark:bg-[#0B0F17] p-5 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-slate-100 dark:bg-[#161D2C] border border-slate-200 dark:border-white/[0.08] text-[#9A6B20] dark:text-[#D4A55A] rounded-xl">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F3F5F8]">
                Chiarimenti tecnici accesso studenti
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#8E9AAE]">
                Guida docente sulla gestione delle classi e degli account Google Workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="p-1.5 rounded-lg text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs leading-relaxed text-slate-600 dark:text-[#A3AFBF]">
          <div className="pb-4 space-y-1.5">
            <p className="font-display font-bold text-slate-900 dark:text-[#F3F5F8] text-sm">
              <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-2">01.</span>
              Limite di accessi simultanei: non esiste
            </p>
            <p>
              La piattaforma e l&apos;infrastruttura cloud supportano <strong className="text-slate-900 dark:text-[#F3F5F8]">centinaia di connessioni simultanee</strong> senza limiti di utenti concorrenti. Se alcuni studenti entrano e altri no, la causa non è mai il numero di dispositivi collegati contemporaneamente.
            </p>
          </div>

          <div className="py-4 space-y-1.5">
            <p className="font-display font-bold text-slate-900 dark:text-[#F3F5F8] text-sm">
              <span className="font-mono text-[#9A6B20] dark:text-[#D4A55A] mr-2">02.</span>
              Policy Google Workspace per minori (&lt;18 anni)
            </p>
            <p>
              Negli istituti italiani con Google Workspace for Education, Google blocca l&apos;accesso OAuth di terze parti per gli studenti minori di 18 anni con il messaggio <em className="text-slate-700 dark:text-[#C6D0DF]">&quot;Accesso bloccato: l&apos;amministratore della tua organizzazione non ha verificato questa app&quot;</em> (errore <code className="font-mono text-[#9A6B20] dark:text-[#D4A55A]">admin_policy_enforced</code>).
            </p>
            <p className="text-slate-600 dark:text-[#8E9AAE]">
              Gli studenti maggiorenni o i docenti riescono invece ad accedere con Google perché i loro account non rientrano in tale restrizione.
            </p>
          </div>

          <div className="py-4 space-y-1.5">
            <p className="font-display font-bold text-slate-900 dark:text-[#F3F5F8] text-sm">
              <span className="font-mono text-sky-700 dark:text-sky-400 mr-2">03.</span>
              Cookie di terze parti e browser interni su smartphone
            </p>
            <p>
              Su Safari (iPhone) o Chrome mobile i pop-up OAuth o i cookie cross-origin vengono spesso bloccati. Inoltre, aprendo il link dentro WhatsApp o Google Classroom, Google blocca il login nel browser incorporato (<code className="font-mono text-slate-700 dark:text-[#C6D0DF]">disallowed_useragent</code>).
            </p>
          </div>

          <div className="py-4 space-y-2">
            <p className="font-display font-bold text-emerald-700 dark:text-emerald-300 text-sm">
              <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-2">04.</span>
              Soluzione garantita: Accesso Studente o Pseudonimizzazione
            </p>
            <p>
              Dalla Home gli studenti possono usare la scheda <strong className="text-slate-900 dark:text-[#F3F5F8]">Studente</strong> (Nome, Cognome, Classe ed email scolastica) oppure la scheda <strong className="text-emerald-700 dark:text-emerald-300">Pseudonimizzazione</strong> (solo codice anonimo generato dal docente).
            </p>
            <ul className="list-disc list-inside text-slate-700 dark:text-[#C6D0DF] space-y-1 pt-1">
              <li>Funziona su qualsiasi computer, tablet o smartphone senza pop-up Google.</li>
              <li>Non richiede approvazioni dell&apos;amministratore Google Workspace.</li>
              <li>Voti, risposte e segnalazioni anti-copia vengono registrati regolarmente nel registro docente.</li>
            </ul>
          </div>

          <div className="pt-4 space-y-2">
            <p className="font-display font-bold text-rose-700 dark:text-rose-300 text-sm">
              <span className="font-mono text-rose-700 dark:text-rose-400 mr-2">05.</span>
              Blocco cookie di sessione su iPhone e iPad
            </p>
            <p>
              Se su iOS lo stesso account che funziona su Android viene interrotto dopo la scelta account, è quasi sempre la protezione ITP di Safari sui cookie tra siti.
            </p>
            <ol className="list-decimal list-inside text-slate-700 dark:text-[#C6D0DF] space-y-1.5 pl-1">
              <li><strong className="text-slate-900 dark:text-[#F3F5F8]">Usa Google Chrome per iOS</strong> per aprire direttamente il link.</li>
              <li><strong className="text-slate-900 dark:text-[#F3F5F8]">Disattiva &quot;Blocca cookie tra siti&quot;</strong> in <em>Impostazioni → Safari</em> e ricarica.</li>
              <li><strong className="text-slate-900 dark:text-[#F3F5F8]">Apri una scheda Privata</strong> in Safari e incolla il link della prova.</li>
            </ol>
            <p className="text-slate-600 dark:text-[#8E9AAE] pt-1">
              Per sbloccare definitivamente gli account scolastici, l&apos;amministratore può autorizzare l&apos;app in <code className="font-mono text-slate-700 dark:text-[#C6D0DF]">admin.google.com</code> → <em>Sicurezza → Controllo accessi e dati → Controlli API</em>.
            </p>
          </div>
        </div>

        <div className="p-4 bg-slate-100 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold rounded-xl text-xs cursor-pointer transition-colors"
          >
            Ho capito, chiudi
          </button>
        </div>
      </div>
    </div>
  );
};
