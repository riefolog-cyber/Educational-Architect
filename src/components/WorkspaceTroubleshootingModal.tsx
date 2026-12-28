import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useDialogFocusTrap } from "../hooks/useDialogFocusTrap";

interface WorkspaceTroubleshootingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function WorkspaceTroubleshootingModal({
  isOpen,
  onClose,
}: WorkspaceTroubleshootingModalProps) {
  const workspaceModalRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(isOpen, workspaceModalRef, onClose);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Diagnostica accesso dominio scolastico"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-[#0C0F14]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        ref={workspaceModalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="ea-surface rounded-2xl max-w-xl w-full p-6 sm:p-7 space-y-5 text-left text-slate-800 dark:text-slate-200 text-xs relative my-8 outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE2EC] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              Diagnostica accesso dominio scolastico
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Le tre cause più frequenti con gli account{" "}
              <span className="font-mono text-blue-700 dark:text-blue-400">@ferrarisfermiclass.it</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5 max-h-[60vh] overflow-y-auto pr-1 leading-relaxed divide-y divide-[#DCE2EC] dark:divide-white/[0.06]">
          <div className="space-y-1.5">
            <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              01. Politiche Google Workspace per minori di 18 anni
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Negli istituti scolastici, Google blocca per impostazione predefinita l&apos;accesso OAuth esterno agli
              studenti minorenni (<i>admin_policy_enforced</i>).
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-300/90">
              <strong>Soluzione immediata:</strong> utilizza la scheda <b>Studente</b> oppure{" "}
              <b>Pseudonimizzazione</b>. Per sbloccare OAuth, l&apos;amministratore Google può autorizzare l&apos;app in{" "}
              <i>admin.google.com &rarr; Sicurezza &rarr; Controlli API</i>.
            </p>
          </div>

          <div className="pt-4 space-y-1.5">
            <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              02. Link aperto nel browser interno di WhatsApp o Classroom
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Se il link viene aperto dentro WhatsApp o Classroom (WebView), Google rifiuta l&apos;accesso con errore{" "}
              <code className="font-mono text-amber-700 dark:text-amber-300">403: disallowed_useragent</code>.
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-300/90">
              <strong>Soluzione:</strong> tocca i tre puntini <b>⋮</b> in alto a destra e seleziona{" "}
              <b>Apri in Chrome</b> o <b>Apri in Safari</b>, oppure usa la scheda <b>Studente</b>.
            </p>
          </div>

          <div className="pt-4 space-y-1.5">
            <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              03. Blocco dei pop-up su smartphone
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Safari su iPhone e alcuni browser Android sopprimono le finestre pop-up di autenticazione.
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-300/90">
              <strong>Soluzione:</strong> usa il pulsante <b>Accedi con reindirizzamento (mobile)</b> nella scheda
              Docente oppure la scheda <b>Studente</b>.
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-[#DCE2EC] dark:border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#EEF1F6] dark:bg-[#1B222D] hover:bg-[#E2E8F0] dark:hover:bg-[#1E293B] text-slate-900 dark:text-white border border-[#DCE2EC] dark:border-white/[0.1] font-medium text-xs rounded-lg transition-colors cursor-pointer"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
