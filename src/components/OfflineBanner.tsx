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
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2.5 rounded-xl bg-white dark:bg-[#101622] border border-amber-400/45 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-100 shadow-2xl max-w-md"
    >
      <WifiOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
      <span>
        Connessione assente: puoi continuare a lavorare, le risposte restano salvate localmente e verranno inviate appena torna la rete.
      </span>
    </div>
  );
};
