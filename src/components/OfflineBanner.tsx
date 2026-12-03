import React from "react";
import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2.5 rounded-xl bg-amber-950/95 border border-amber-400/50 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-2xl backdrop-blur-md max-w-md"
    >
      <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
      <span>
        Connessione assente: puoi continuare a lavorare, le risposte restano salvate localmente e verranno inviate appena torna la rete.
      </span>
    </div>
  );
};
