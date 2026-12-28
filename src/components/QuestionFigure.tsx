import React, { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { normalizeQuestionImage } from "../utils/googleFormsLink";

/** Figura della domanda (importata da Google Moduli o allegata dal docente). */
export const QuestionFigure: React.FC<{ src?: string }> = ({ src }) => {
  const safeSrc = normalizeQuestionImage(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc) return null;

  if (failed) {
    return (
      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-[#DCE2EC] dark:border-white/15 bg-slate-50 dark:bg-[#0C0F14]/60 text-[11px] text-slate-600 dark:text-slate-400">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Immagine non disponibile offline o bloccata dalla rete scolastica.</span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt="Figura della domanda"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailed(true)}
      onContextMenu={(e) => e.preventDefault()}
      className="block max-h-64 w-auto max-w-full rounded-xl border border-[#DCE2EC] dark:border-white/10 bg-white p-2 object-contain print:max-h-none print:max-w-full print:border-slate-300 select-none pointer-events-auto"
    />
  );
};
