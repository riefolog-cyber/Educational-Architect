import React, { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowIOSGuide(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-[#111622]/90 hover:bg-slate-200/80 dark:hover:bg-[#1C2538] border border-emerald-400/35 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        title="Installa Educational Architect sul dispositivo per accesso rapido e tenuta offline"
      >
        <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
        <span>Installa App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-[#111622]/90 hover:bg-slate-200/80 dark:hover:bg-[#1C2538] border border-slate-300 dark:border-white/[0.14] px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
          <span>Installa su iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Istruzioni installazione su iPhone e iPad"
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-[#06090F]/85 backdrop-blur-sm p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.1] p-6 shadow-2xl text-left space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F3F5F8]">
                  Installa su iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
                  aria-label="Chiudi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-600 dark:text-[#A3AFBF] space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Tocca il pulsante <strong className="text-slate-900 dark:text-[#F3F5F8]">Condividi</strong> nella barra di Safari.
                </li>
                <li>
                  Scorri verso il basso e seleziona{" "}
                  <strong className="text-slate-900 dark:text-[#F3F5F8]">Aggiungi alla schermata Home</strong>.
                </li>
                <li>
                  Conferma con <strong className="text-slate-900 dark:text-[#F3F5F8]">Aggiungi</strong> per avviare l'app a schermo intero.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 py-2.5 text-xs font-bold text-[#04140E] transition-colors cursor-pointer"
              >
                Ho capito
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
