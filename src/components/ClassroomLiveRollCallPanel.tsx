import React from "react";
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { copyTextToClipboard } from "../utils";

export interface ClassroomLiveRollCallData {
  targetClasses: string[];
  presentCount: number;
  expectedTotal: number;
  missingEntries: Array<{ code: string; fullName: string }>;
}

export interface ClassroomLiveRollCallPanelProps {
  rollCall: ClassroomLiveRollCallData;
  blindLimMode: boolean;
  showMissingRollCall: boolean;
  copiedMissingList: boolean;
  copiedRollCallCode: string | null;
  onToggleMissingRollCall: () => void;
  onCopiedMissingList: () => void;
  onCopiedRollCallCode: (code: string) => void;
}

const ClassroomLiveRollCallPanel: React.FC<ClassroomLiveRollCallPanelProps> = React.memo(
  ({
    rollCall,
    blindLimMode,
    showMissingRollCall,
    copiedMissingList,
    copiedRollCallCode,
    onToggleMissingRollCall,
    onCopiedMissingList,
    onCopiedRollCallCode,
  }) => {
    const missingCount = rollCall.missingEntries.length;

    return (
      <div className="p-3.5 rounded-2xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] space-y-2.5 animate-fadeIn">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] px-2 py-0.5 rounded-md bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25">
              Appello Pseudonimizzazione · {rollCall.targetClasses.join(", ")}
            </span>
            <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#F3F5F8]">
              {rollCall.presentCount}/{rollCall.expectedTotal} presenti
            </span>
            {missingCount === 0 ? (
              <span className="text-blue-700 dark:text-blue-300 font-medium">
                Tutti gli alunni della classe risultano connessi.
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-300 font-medium">
                · {missingCount} {missingCount === 1 ? "non ancora connesso" : "non ancora connessi"}
              </span>
            )}
          </div>
          {missingCount > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  const items = rollCall.missingEntries.map((e) =>
                    blindLimMode ? e.code : `${e.fullName} (${e.code})`
                  );
                  const summaryText = `Assenti verifica ${rollCall.targetClasses.join(", ")} (${missingCount}/${rollCall.expectedTotal}): ${items.join(", ")}`;
                  const ok = await copyTextToClipboard(summaryText);
                  if (ok) onCopiedMissingList();
                }}
                title="Copia l'elenco degli assenti pronto da incollare sul registro di classe"
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-200/80 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedMissingList ? (
                  <Check className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                )}
                <span>{copiedMissingList ? "Elenco copiato!" : `Copia assenti (${missingCount})`}</span>
              </button>
              <button
                type="button"
                onClick={onToggleMissingRollCall}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>{showMissingRollCall ? "Nascondi mancanti" : "Mostra mancanti"}</span>
                {showMissingRollCall ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </div>
        {showMissingRollCall && missingCount > 0 && (
          <div className="pt-2 border-t border-slate-200/90 dark:border-white/[0.07] flex flex-wrap gap-1.5">
            {rollCall.missingEntries.map((entry) => {
              const isCopied = copiedRollCallCode === entry.code;
              return (
                <button
                  key={entry.code}
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(entry.code);
                    if (ok) onCopiedRollCallCode(entry.code);
                  }}
                  title="Clicca per copiare il codice anonimo dell'alunno (utile se ha smarrito il talloncino)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-200/80 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 text-xs transition-colors cursor-pointer"
                >
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                    {entry.code}
                  </span>
                  {!blindLimMode && (
                    <span className="text-slate-700 dark:text-[#C6D0DF] font-medium max-w-[160px] truncate">
                      {entry.fullName}
                    </span>
                  )}
                  {isCopied ? (
                    <Check className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />
                  ) : (
                    <Copy className="w-2.5 h-2.5 text-slate-500 dark:text-[#6F7B91] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);

ClassroomLiveRollCallPanel.displayName = "ClassroomLiveRollCallPanel";

export default ClassroomLiveRollCallPanel;
