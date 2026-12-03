import React from "react";
import { HelpCircle, X } from "lucide-react";

export interface TeacherAccessHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TeacherAccessHelpModal: React.FC<TeacherAccessHelpModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chiarimenti tecnici accesso studenti"
      onClick={onClose}
      className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-white/10 w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-fadeIn"
      >
        <div className="flex justify-between items-center bg-slate-950 p-5 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Chiarimenti Tecnici Accesso Studenti</h3>
              <p className="text-[11px] text-slate-400">Guida per il docente sulla gestione delle classi e degli account Google</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs leading-relaxed text-slate-300">
          <div className="p-3.5 bg-teal-500/10 border border-teal-500/20 rounded-2xl space-y-1">
            <p className="font-bold text-teal-300 flex items-center gap-1.5 text-sm">
              <span>✓ 1. Limite di Accessi Simultanei: NON ESISTE</span>
            </p>
            <p className="text-teal-200/90 text-[11px]">
              La piattaforma e i server Cloud di Firebase supportano <b>centinaia di connessioni simultanee</b> senza alcun rallentamento o quota di utenti concorrenti. Se alcuni studenti entrano e altri no, la causa <b>non è</b> il numero di studenti collegati contemporaneamente.
            </p>
          </div>

          <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-1.5">
            <p className="font-bold text-amber-300 flex items-center gap-1.5 text-sm">
              <span>⚠️ 2. La Vera Causa: Policy Google Workspace per Minori (&lt;18 anni)</span>
            </p>
            <p className="text-slate-300 text-[11px]">
              Negli istituti scolastici italiani che usano Google Workspace for Education, Google ha attivato una policy di sicurezza restrittiva: per tutti gli studenti minori di 18 anni, <b>l&apos;accesso con pulsante Google a qualsiasi applicazione web di terze parti viene bloccato</b> con il messaggio <i>&quot;Accesso bloccato: l&apos;amministratore della tua organizzazione non ha verificato questa app&quot;</i> (errore <code>admin_policy_enforced</code>).
            </p>
            <p className="text-slate-400 text-[11px]">
              Gli studenti maggiorenni (es. 5ª superiore) o i docenti invece riescono ad accedere con Google perché i loro account non sono soggetti a questa restrizione.
            </p>
          </div>

          <div className="p-3.5 bg-indigo-500/10 border border-indigo-500/20 rounded-2xl space-y-1.5">
            <p className="font-bold text-indigo-300 flex items-center gap-1.5 text-sm">
              <span>📱 3. Cookie di Terze Parti e Pop-up su Smartphone</span>
            </p>
            <p className="text-slate-300 text-[11px]">
              Se gli studenti aprono il link dal cellulare su Safari (iPhone) o Chrome mobile, i browser bloccano spesso i pop-up di login o i cookie cross-origin. Inoltre, se il link viene toccato all&apos;interno di WhatsApp o Google Classroom, Google blocca il login OAuth nel browser interno (errore <i>disallowed_useragent</i>).
            </p>
          </div>

          <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl space-y-1.5">
            <p className="font-bold text-emerald-300 flex items-center gap-1.5 text-sm">
              <span>💡 4. La Soluzione Garantita: Accesso Diretto Studente</span>
            </p>
            <p className="text-emerald-100 text-[11px] leading-relaxed">
              Nella schermata di benvenuto dell&apos;app abbiamo reso predefinita la scheda <b>&quot;Accesso Studente&quot;</b>.
              <br />
              L&apos;alunno inserisce semplicemente <b>Nome, Cognome, Classe</b> e la sua email <b>@ferrarisfermiclass.it</b>:
            </p>
            <ul className="list-disc list-inside text-emerald-200/90 text-[11px] space-y-0.5 pt-1">
              <li>Funziona sempre al 100% su qualsiasi computer, tablet o smartphone.</li>
              <li>Non richiede approvazioni di Google Workspace né sblocco di pop-up.</li>
              <li>Tutti i voti, risposte e note anticopia vengono registrati regolarmente a suo nome nel presente registro docente!</li>
            </ul>
          </div>

          <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl space-y-2">
            <p className="font-bold text-rose-300 flex items-center gap-1.5 text-sm">
              <span>📱 5. Blocco accesso Google / cookie di sessione su iPhone e iPad</span>
            </p>
            <p className="text-slate-300 text-[11px] leading-relaxed">
              Se su iPhone/iPad compare una schermata di blocco Google Admin o l&apos;accesso viene interrotto subito dopo la scelta dell&apos;account:
            </p>
            <div className="space-y-1.5 text-[11px] text-slate-200">
              <p><b>Perché accade su iPhone (anche quando con lo stesso account su Android si entra)?</b></p>
              <p className="text-slate-400">
                Se con lo stesso account scolastico su Android l&apos;accesso riesce e su iPhone no, spesso <b>non è un problema di permessi dell&apos;account</b>: è Safari su iOS che blocca i cookie di sessione tra siti (protezione ITP anti-tracciamento) e invia automaticamente la sessione scolastica di Classroom/Drive.
              </p>
              <p><b>Come far entrare subito gli studenti da iPhone (3 opzioni):</b></p>
              <ol className="list-decimal list-inside text-rose-200/90 space-y-1.5 pl-1">
                <li><b>Aprire con Google Chrome per iOS:</b> Se lo studente ha l&apos;app Chrome su iPhone, il link si apre direttamente senza blocchi.</li>
                <li><b>Disattivare &quot;Blocca cookie tra siti&quot; in Safari:</b> Su iPhone andare in <i>Impostazioni &rarr; Safari</i> e disattivare la spunta su <i>&quot;Blocca cookie tra siti&quot;</i> (o <i>&quot;Impedisci tracciamento tra siti&quot;</i>), quindi ricaricare il link.</li>
                <li><b>Scheda Privata (Anonima) in Safari:</b> Aprire Safari, toccare l&apos;icona schede in basso a destra, scegliere <i>&quot;Privata&quot;</i> e incollare il link della prova.</li>
              </ol>
              <p className="pt-1"><b>Per sbloccare definitivamente gli account scolastici:</b></p>
              <p className="text-slate-400">
                L&apos;amministratore Google Workspace dell&apos;istituto può autorizzare l&apos;applicazione da <code>admin.google.com</code> &rarr; <i>Sicurezza</i> &rarr; <i>Controllo accessi e dati</i> &rarr; <i>Controlli API</i> per l&apos;Unità Organizzativa degli Studenti.
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 bg-slate-950 border-t border-white/5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors"
          >
            Ho Capito, Chiudi
          </button>
        </div>
      </div>
    </div>
  );
};
