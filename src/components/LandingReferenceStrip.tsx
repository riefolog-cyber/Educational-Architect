import React, { useState } from "react";
import { KeyRound } from "lucide-react";
import { PrivacyBannerBox } from "./PrivacyBannerBox";
import { ZeroPiiGuideCard } from "./ZeroPiiGuideCard";
import EDITORIAL_PRIVACY_IMG from "../assets/images/student_desk_focus.webp";

export const __moduleReact = React;

interface LandingReferenceStripProps {
  showQuickTryButton: boolean;
  onOpenPrivacyModal: () => void;
  onSelectZeroPiiTab: () => void;
}

export default function LandingReferenceStrip({
  showQuickTryButton,
  onOpenPrivacyModal,
  onSelectZeroPiiTab,
}: LandingReferenceStripProps) {
  const [privacyImgFailed, setPrivacyImgFailed] = useState(false);

  return (
    <section
      aria-label="Conformità normativa e guida Pseudonimizzazione"
      className="pt-8 border-t border-[#DCE2EC] dark:border-slate-400/[0.14] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
    >
      <div className="lg:col-span-8 grid grid-cols-1 gap-5">
        <div id="privacy-overview">
          <PrivacyBannerBox onOpenModal={onOpenPrivacyModal} />
        </div>
        <div id="guida-zeropii">
          <ZeroPiiGuideCard showQuickTryButton={showQuickTryButton} onSelectZeroPiiTab={onSelectZeroPiiTab} />
        </div>
      </div>

      <div className="lg:col-span-4 relative rounded-2xl overflow-hidden border border-[#DCE2EC] dark:border-slate-400/[0.14] bg-[#131820] aspect-[4/3] lg:aspect-auto lg:h-full min-h-[220px] shadow-[0_14px_34px_-22px_rgba(15,23,42,0.24)] dark:shadow-[0_18px_44px_-24px_rgba(0,0,0,0.7)]">
        {!privacyImgFailed ? (
          <img
            src={EDITORIAL_PRIVACY_IMG}
            alt="Postazione di studio in grafite con blocco in vetro satinato, quaderno a punti e penna blu cobalto"
            width={960}
            height={720}
            decoding="async"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setPrivacyImgFailed(true)}
            className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[#131820]">
            <KeyRound className="w-8 h-8 text-blue-400/80" />
            <p className="font-display text-sm font-semibold text-white">Tutela dei dati a due domini</p>
          </div>
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0C0F14]/88 via-[#0C0F14]/25 to-transparent"
        />
        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 space-y-1 text-left">
          <p className="font-mono text-[11px] text-blue-300">Principio di minimizzazione</p>
          <p className="font-display text-sm font-semibold text-white leading-snug">
            Chiavi di decodifica esclusivamente sul dispositivo del docente.
          </p>
        </div>
      </div>
    </section>
  );
}
