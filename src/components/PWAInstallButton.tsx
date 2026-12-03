import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors cursor-pointer shadow-sm"
        title="Installa Educational Architect sul dispositivo per accesso rapido e tenuta offline"
      >
        <Download className="w-3.5 h-3.5 text-emerald-300" />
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
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-300" />
          <span>Installa su iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Istruzioni installazione su iPhone e iPad"
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl text-left space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-display font-bold text-white">
                  Installa su iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
                  aria-label="Chiudi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Tocca il pulsante <strong className="text-white">Condividi</strong> nella barra di Safari.
                </li>
                <li>
                  Scorri verso il basso e seleziona{" "}
                  <strong className="text-white">Aggiungi alla schermata Home</strong>.
                </li>
                <li>
                  Conferma con <strong className="text-white">Aggiungi</strong> per avviare l'app a schermo intero.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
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
