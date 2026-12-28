import React, { useEffect, useState } from "react";
import {
  BookOpen,
  PlusCircle,
  Download,
  RefreshCw,
  Search,
  X,
  Check,
  Pencil,
  Trash2,
  GitBranch,
} from "lucide-react";
import {
  ExamLibraryItem,
  formatLibraryDate,
} from "../utils/examLibrary";

interface ExamLibraryPanelProps {
  library: ExamLibraryItem[];
  libraryLoading: boolean;
  librarySaving: boolean;
  librarySearch: string;
  onLibrarySearchChange: (value: string) => void;
  libraryTypeFilter: "all" | "Quiz" | "Workbook";
  onLibraryTypeFilterChange: (value: "all" | "Quiz" | "Workbook") => void;
  libraryMsg: string | null;
  onDismissLibraryMsg: () => void;
  loadedLibraryItemId: string | null;
  renamingLibraryId: string | null;
  renamingTitle: string;
  isSavingRename: boolean;
  onRenamingTitleChange: (value: string) => void;
  onSaveRename: (item: ExamLibraryItem) => void;
  onCancelRename: () => void;
  onStartRename: (item: ExamLibraryItem) => void;
  hasEditorJson: boolean;
  onSaveCurrentToLibrary: () => void;
  onExportBackup: () => void;
  onTriggerImportBackup: () => void;
  onRefreshLibrary: () => void;
  onLoadItem: (item: ExamLibraryItem) => void;
  onExportItem: (item: ExamLibraryItem) => void;
  onDeleteItem: (item: ExamLibraryItem) => void;
  onGenerateVariant?: (item: ExamLibraryItem) => Promise<void>;
  generatingVariantId?: string | null;
  libraryImportRef: React.RefObject<HTMLInputElement | null>;
  onImportBackupFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const ExamLibraryPanel: React.FC<ExamLibraryPanelProps> = React.memo(({
  library,
  libraryLoading,
  librarySaving,
  librarySearch,
  onLibrarySearchChange,
  libraryTypeFilter,
  onLibraryTypeFilterChange,
  libraryMsg,
  onDismissLibraryMsg,
  loadedLibraryItemId,
  renamingLibraryId,
  renamingTitle,
  isSavingRename,
  onRenamingTitleChange,
  onSaveRename,
  onCancelRename,
  onStartRename,
  hasEditorJson,
  onSaveCurrentToLibrary,
  onExportBackup,
  onTriggerImportBackup,
  onRefreshLibrary,
  onLoadItem,
  onExportItem,
  onDeleteItem,
  onGenerateVariant,
  generatingVariantId = null,
  libraryImportRef,
  onImportBackupFileChange,
}) => {
  const [confirmDeleteLibraryId, setConfirmDeleteLibraryId] = useState<string | null>(null);

  useEffect(() => {
    if (renamingLibraryId) {
      setConfirmDeleteLibraryId(null);
    }
  }, [renamingLibraryId]);

  const q = librarySearch.trim().toLowerCase();
  const filteredLibrary = library.filter((it) => {
    if (libraryTypeFilter !== "all" && it.examType !== libraryTypeFilter) return false;
    if (!q) return true;
    return (
      it.title.toLowerCase().includes(q) ||
      (it.source || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>Libreria verifiche salvate</span>
            <span className="text-slate-600 dark:text-[#8E9AAE] font-mono tabular-nums font-normal text-xs">
              ({library.length})
            </span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-[#8E9AAE] mt-0.5 leading-snug">
            Sincronizzata nel Cloud · Salva e riapri le tue verifiche su ogni dispositivo.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <input
            ref={libraryImportRef}
            type="file"
            aria-label="Importa file di backup libreria verifiche"
            accept=".json,application/json"
            onChange={onImportBackupFileChange}
            className="hidden"
          />
          {hasEditorJson && (
            <button
              type="button"
              onClick={onSaveCurrentToLibrary}
              disabled={librarySaving}
              title="Salva la verifica presente nell'editor dentro la tua libreria"
              className="px-3 py-1.5 text-xs font-bold text-white bg-blue-500 hover:bg-blue-400 rounded-lg cursor-pointer transition-colors disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{librarySaving ? "Salvataggio..." : "Salva attuale"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExportBackup}
            disabled={libraryLoading || library.length === 0}
            title="Esporta tutte le tue verifiche salvate in un file di backup"
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] rounded-lg cursor-pointer transition-colors disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup</span>
          </button>
          <button
            type="button"
            onClick={onTriggerImportBackup}
            disabled={libraryLoading}
            title="Importa verifiche da un file di backup"
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] rounded-lg cursor-pointer transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <span>Ripristina</span>
          </button>
          <button
            type="button"
            onClick={onRefreshLibrary}
            disabled={libraryLoading}
            title="Aggiorna elenco verifiche salvate"
            aria-label="Aggiorna elenco verifiche salvate"
            className="p-1.5 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-900/[0.045] dark:hover:bg-white/[0.05] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${libraryLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Search & Type Segmented Filter */}
      {library.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 dark:text-[#6F7B91] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Cerca verifica per titolo nella libreria"
              placeholder="Cerca verifica per titolo..."
              value={librarySearch}
              onChange={(e) => onLibrarySearchChange(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-lg text-slate-900 dark:text-[#F3F5F8] placeholder:text-slate-400 dark:placeholder:text-[#5F6C82] outline-none transition-colors"
            />
            {librarySearch && (
              <button
                type="button"
                onClick={() => onLibrarySearchChange("")}
                aria-label="Pulisci ricerca"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center p-0.5 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] rounded-lg text-xs shrink-0">
            {(["all", "Quiz", "Workbook"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onLibraryTypeFilterChange(t)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  libraryTypeFilter === t
                    ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8]"
                    : "text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                }`}
              >
                {t === "all" ? "Tutte" : t}
              </button>
            ))}
          </div>
        </div>
      )}

      {libraryMsg && (
        <div className="flex items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200 bg-blue-500/10 border border-blue-500/25 rounded-lg px-3 py-2 leading-snug">
          <span>{libraryMsg}</span>
          <button
            type="button"
            onClick={onDismissLibraryMsg}
            aria-label="Chiudi avviso libreria"
            className="text-blue-700 dark:text-blue-300 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {libraryLoading ? (
        <div className="space-y-2 py-1">
          <div className="h-12 bg-slate-100 dark:bg-[#1B222D] rounded-lg" />
          <div className="h-12 bg-slate-100 dark:bg-[#1B222D] rounded-lg" />
        </div>
      ) : library.length === 0 ? (
        <div className="py-5 px-3 text-center border border-dashed border-[#DCE2EC] dark:border-white/[0.1] rounded-xl space-y-1.5">
          <p className="text-xs font-medium text-slate-700 dark:text-[#C6D0DF]">
            Nessuna verifica salvata al momento
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#6F7B91] max-w-sm mx-auto leading-relaxed">
            Genera una prova con l&apos;IA, importala da Google Moduli oppure incolla un JSON nell&apos;editor e premi &ldquo;Salva attuale&rdquo;.
          </p>
        </div>
      ) : filteredLibrary.length === 0 ? (
        <div className="py-4 px-3 text-center border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl space-y-2">
          <p className="text-xs text-slate-600 dark:text-[#8E9AAE]">
            Nessuna verifica corrisponde ai filtri attuali.
          </p>
          <button
            type="button"
            onClick={() => {
              onLibrarySearchChange("");
              onLibraryTypeFilterChange("all");
            }}
            className="text-xs font-medium text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 underline cursor-pointer"
          >
            Mostra tutte le verifiche
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] max-h-64 overflow-y-auto border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl bg-white dark:bg-[#131820]">
          {filteredLibrary.map((item) => {
            const isLoaded = loadedLibraryItemId === item.id;
            const isGenVariant = generatingVariantId === item.id;
            return (
              <div
                key={item.id}
                className={`px-3.5 py-2.5 transition-colors hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.025] ${
                  isLoaded ? "bg-blue-500/[0.06]" : ""
                }`}
              >
                {renamingLibraryId === item.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onSaveRename(item);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      aria-label="Nuovo titolo della verifica"
                      value={renamingTitle}
                      onChange={(e) => onRenamingTitleChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          onCancelRename();
                        }
                      }}
                      autoFocus
                      placeholder="Nuovo titolo della verifica..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-100 dark:bg-[#0C0F14] border border-blue-400 rounded-lg text-slate-900 dark:text-[#F3F5F8] font-medium outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSavingRename || !renamingTitle.trim()}
                      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isSavingRename ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" />
                      )}
                      <span>Salva</span>
                    </button>
                    <button
                      type="button"
                      onClick={onCancelRename}
                      disabled={isSavingRename}
                      title="Annulla"
                      aria-label="Annulla rinomina"
                      className="p-1.5 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p
                            className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] truncate"
                            title={item.title}
                          >
                            {item.title}
                          </p>
                          {isLoaded && (
                            <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                              · In editor
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] tabular-nums mt-0.5 truncate">
                          <span className={item.examType === "Workbook" ? "text-[#4338CA] dark:text-[#818CF8] font-medium" : "text-blue-700 dark:text-blue-300 font-medium"}>
                            {item.examType}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{item.questionCount} quesiti</span>
                          {formatLibraryDate(item.updatedAt) && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{formatLibraryDate(item.updatedAt)}</span>
                            </>
                          )}
                          {item.source && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{item.source}</span>
                            </>
                          )}
                          {item.syncedToCloud === false && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-amber-700 dark:text-amber-300">Solo locale (sync in sospeso)</span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLoadItem(item)}
                          className="px-2.5 py-1 bg-blue-500/15 hover:bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-500/30 font-semibold text-[11px] rounded-lg flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          <Check className="w-3 h-3" />
                          <span>Carica</span>
                        </button>
                        {onGenerateVariant && (
                          <button
                            type="button"
                            onClick={() => onGenerateVariant(item)}
                            disabled={!!generatingVariantId}
                            title={`Genera una variante parallela (Fila B) equivalente a "${item.title}"`}
                            className="px-2 py-1 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/30 font-semibold text-[11px] rounded-lg flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            {isGenVariant ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <GitBranch className="w-3 h-3" />
                            )}
                            <span>{isGenVariant ? "Fila B..." : "Fila B"}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteLibraryId(null);
                            onStartRename(item);
                          }}
                          aria-label={`Rinomina "${item.title}"`}
                          title={`Rinomina "${item.title}"`}
                          className="p-1.5 text-slate-600 dark:text-[#8E9AAE] hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-900/[0.045] dark:hover:bg-white/[0.05] rounded-lg cursor-pointer transition-colors shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportItem(item)}
                          aria-label={`Scarica "${item.title}" in formato JSON`}
                          title={`Scarica "${item.title}" (.json)`}
                          className="p-1.5 text-slate-600 dark:text-[#8E9AAE] hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-900/[0.045] dark:hover:bg-white/[0.05] rounded-lg cursor-pointer transition-colors shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteLibraryId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteItem(item);
                                setConfirmDeleteLibraryId(null);
                              }}
                              className="px-2 py-1 bg-rose-500 hover:bg-rose-400 text-[#0C0F14] font-bold text-[10px] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Elimina
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLibraryId(null)}
                              className="px-1.5 py-1 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] text-[10px] rounded-lg cursor-pointer transition-colors"
                            >
                              Annulla
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLibraryId(item.id)}
                            aria-label={`Elimina "${item.title}"`}
                            title={`Elimina "${item.title}"`}
                            className="p-1.5 text-slate-600 dark:text-[#8E9AAE] hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/10 rounded-lg cursor-pointer transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

export default ExamLibraryPanel;
