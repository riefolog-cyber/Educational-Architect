import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  KeyRound,
  ShieldCheck,
  Users,
  Download,
  Upload,
  Lock,
  Unlock,
  Printer,
  Trash2,
  Plus,
  Pencil,
  Check,
  CheckCircle2,
  AlertCircle,
  Copy,
  Search,
} from "lucide-react";
import {
  ZeroPiiClassRoster,
  ParsedClassRosterGroup,
  appendStudentsToClassRoster,
  buildPrintableCodeSlipsForAllClassesHtml,
  buildPrintableCodeSlipsHtml,
  decryptZeroPiiVault,
  encryptZeroPiiVault,
  generateClassRoster,
  getDefaultSchoolYear,
  parseStudentNamesList,
  parseStudentRostersByClass,
  sortZeroPiiRostersByClass,
} from "../utils/zeroPiiRoster";
import { extractTextFromRosterFile, inferClassNameFromFilename } from "../utils/rosterDocumentImport";
import { normalizeClassLabel } from "../utils/classGrouping";
import { copyTextToClipboard, downloadBlobFile } from "../utils";

interface ZeroPiiRosterModalProps {
  isOpen: boolean;
  onClose: () => void;
  rosters: ZeroPiiClassRoster[];
  onChangeRosters: (next: ZeroPiiClassRoster[]) => void;
  onClearLocalKey: () => void;
  defaultClassName?: string;
}

export const ZeroPiiRosterModal: React.FC<ZeroPiiRosterModalProps> = ({
  isOpen,
  onClose,
  rosters,
  onChangeRosters,
  onClearLocalKey,
  defaultClassName = "",
}) => {
  const [activeTab, setActiveTab] = useState<"rosters" | "vault">("rosters");
  const [selectedRosterId, setSelectedRosterId] = useState<string>("");
  const [classNameInput, setClassNameInput] = useState<string>(defaultClassName || "");
  const [classNameEditedManually, setClassNameEditedManually] = useState<boolean>(false);
  const [schoolYearInput, setSchoolYearInput] = useState<string>(() => getDefaultSchoolYear());
  const [namesText, setNamesText] = useState<string>("");
  const [existingClassMode, setExistingClassMode] = useState<"merge" | "replace">("merge");
  const [singleStudentName, setSingleStudentName] = useState<string>("");
  const [hasUnsavedVaultChanges, setHasUnsavedVaultChanges] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Vault export state
  const [exportPass, setExportPass] = useState("");
  const [exportPassConfirm, setExportPassConfirm] = useState("");
  const [exporting, setExporting] = useState(false);

  const [confirmDeleteRosterId, setConfirmDeleteRosterId] = useState<string | null>(null);
  const [editingEntryCode, setEditingEntryCode] = useState<string | null>(null);
  const [editingEntryName, setEditingEntryName] = useState<string>("");
  const [studentSearch, setStudentSearch] = useState<string>("");
  const [globalSearch, setGlobalSearch] = useState<string>("");
  const [copiedEntryCode, setCopiedEntryCode] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  // Vault import state
  const [importFileText, setImportFileText] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [importPass, setImportPass] = useState("");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rosterCsvInputRef = useRef<HTMLInputElement | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const classNameInputRef = useRef<HTMLInputElement | null>(null);
  const [importingRosterDoc, setImportingRosterDoc] = useState(false);
  const [pendingMultiClassImport, setPendingMultiClassImport] = useState<{
    sourceLabel: string;
    classes: ParsedClassRosterGroup[];
    strippedEmailsCount: number;
  } | null>(null);

  const parsedNamesPreviewCount = useMemo(() => parseStudentNamesList(namesText).length, [namesText]);
  const pastedMultiClassPreview = useMemo(() => {
    if (!namesText.trim()) return null;
    const res = parseStudentRostersByClass(namesText);
    return res.classes.length >= 2 ? res : null;
  }, [namesText]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!isOpen) return;

    if (justOpened) {
      setStudentSearch("");
      setGlobalSearch("");
      setConfirmDeleteRosterId(null);
      setEditingEntryCode(null);
      setEditingEntryName("");
      setPendingMultiClassImport(null);
      setClassNameEditedManually(false);
      const firstDefaultClass = normalizeClassLabel(
        String(defaultClassName || "").split(/[;,]/)[0] || ""
      );
      if (firstDefaultClass) {
        setClassNameInput(firstDefaultClass);
        const matched = rosters.find(
          (r) => normalizeClassLabel(r.className) === firstDefaultClass
        );
        if (matched) {
          setSelectedRosterId(matched.id);
        }
      } else if (rosters.length > 0 && !selectedRosterId) {
        setSelectedRosterId(rosters[0].id);
      }
    } else if (rosters.length > 0 && !selectedRosterId) {
      setSelectedRosterId(rosters[0].id);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editingEntryCode) {
        e.preventDefault();
        setEditingEntryCode(null);
        setEditingEntryName("");
        return;
      }
      if (confirmDeleteRosterId) {
        e.preventDefault();
        setConfirmDeleteRosterId(null);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, defaultClassName, rosters, selectedRosterId, editingEntryCode, confirmDeleteRosterId, onClose]);

  const sortedRosters = useMemo(() => sortZeroPiiRostersByClass(rosters), [rosters]);

  const nonEmptyRosters = useMemo(
    () => sortedRosters.filter((r) => (r.entries?.length || 0) > 0),
    [sortedRosters]
  );

  const selectedRoster = useMemo(
    () => sortedRosters.find((r) => r.id === selectedRosterId) || sortedRosters[0] || null,
    [sortedRosters, selectedRosterId]
  );

  const totalStudents = useMemo(
    () => sortedRosters.reduce((acc, r) => acc + (r.entries?.length || 0), 0),
    [sortedRosters]
  );

  const globalSearchMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || sortedRosters.length < 2) return [];
    const hits: Array<{ rosterId: string; className: string; code: string; fullName: string }> = [];
    for (const r of sortedRosters) {
      const clsLower = r.className.toLowerCase();
      for (const entry of r.entries || []) {
        if (
          entry.fullName.toLowerCase().includes(q) ||
          entry.code.toLowerCase().includes(q) ||
          clsLower.includes(q)
        ) {
          hits.push({
            rosterId: r.id,
            className: r.className,
            code: entry.code,
            fullName: entry.fullName,
          });
          if (hits.length >= 25) return hits;
        }
      }
    }
    return hits;
  }, [globalSearch, sortedRosters]);

  const isPastedMultiClassActive =
    !pendingMultiClassImport &&
    Boolean(pastedMultiClassPreview && pastedMultiClassPreview.classes.length >= 2) &&
    (!normalizeClassLabel(classNameInput) || !classNameEditedManually);

  const matchingExistingRoster = useMemo(() => {
    if (pendingMultiClassImport || isPastedMultiClassActive) return null;
    const norm = normalizeClassLabel(classNameInput);
    if (!norm) return null;
    return sortedRosters.find((r) => normalizeClassLabel(r.className) === norm) || null;
  }, [sortedRosters, classNameInput, pendingMultiClassImport, isPastedMultiClassActive]);

  if (!isOpen) return null;

  const triggerDownload = (content: string, filename: string, mimeType: string) => {
    downloadBlobFile(content, filename, mimeType, 1500);
  };

  const showStatus = (next: { type: "ok" | "err"; text: string } | null) => {
    setStatusMsg(next);
    if (next && modalBodyRef.current) {
      modalBodyRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleGenerateRoster = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    // 1. If a multi-class file (DOC/DOCX/CSV/TXT) is queued, clicking the main button runs batch generation
    if (pendingMultiClassImport && pendingMultiClassImport.classes.length > 0) {
      applyBatchMultiClassImport(
        pendingMultiClassImport.classes,
        pendingMultiClassImport.sourceLabel,
        pendingMultiClassImport.strippedEmailsCount
      );
      return;
    }

    // 2. If user pasted a multi-class list and didn't manually force a single class, run batch generation
    let normClass = normalizeClassLabel(classNameInput);
    if (isPastedMultiClassActive && pastedMultiClassPreview) {
      applyBatchMultiClassImport(
        pastedMultiClassPreview.classes,
        "testo incollato",
        pastedMultiClassPreview.strippedEmailsCount
      );
      return;
    }

    // 3. Single-class generation: if class field is empty, check whether namesText contains a single class header
    let names = parseStudentNamesList(namesText);
    if (!normClass || normClass.length < 2) {
      const parsedFromText = parseStudentRostersByClass(namesText);
      if (parsedFromText.classes.length === 1 && parsedFromText.classes[0].names.length > 0) {
        normClass = normalizeClassLabel(parsedFromText.classes[0].className);
        names = parsedFromText.classes[0].names;
        setClassNameInput(normClass);
      }
    }

    if (!normClass || normClass.length < 2) {
      showStatus({
        type: "err",
        text: "Inserisci prima la Classe / Sezione (es. 3B, 4A INF) nel campo in alto a sinistra.",
      });
      window.setTimeout(() => classNameInputRef.current?.focus(), 60);
      return;
    }
    if (names.length === 0) {
      showStatus({
        type: "err",
        text: "Incolla almeno uno studente o importa un file CSV / TXT / DOC / DOCX con i nominativi.",
      });
      return;
    }
    const existing = rosters.find((r) => normalizeClassLabel(r.className) === normClass) || null;
    let generated: ZeroPiiClassRoster;
    let feedbackText: string;
    if (existing && existingClassMode === "merge") {
      const merged = appendStudentsToClassRoster(
        existing,
        names,
        schoolYearInput || existing.schoolYear || getDefaultSchoolYear()
      );
      generated = merged.roster;
      if (merged.addedCount === 0) {
        showStatus({
          type: "ok",
          text: `Tutti i nominativi inseriti erano già presenti in ${existing.className} (nessuna modifica).`,
        });
        setNamesText("");
        return;
      }
      feedbackText = `Aggiunti ${merged.addedCount} nuovi alunni alla classe ${generated.className} (totale ${generated.entries.length}, codici esistenti invariati). Ricorda di salvare il file chiave cifrato!`;
    } else {
      generated = generateClassRoster(normClass, names, existing, schoolYearInput || getDefaultSchoolYear());
      feedbackText = `Generati ${generated.entries.length} codici anonimi per la classe ${generated.className} (solo sul tuo browser). Ricorda di esportare il file chiave cifrato!`;
    }
    const next = sortZeroPiiRostersByClass(
      existing
        ? rosters.map((r) => (r.id === existing.id ? generated : r))
        : [...rosters, generated]
    );
    onChangeRosters(next);
    setSelectedRosterId(generated.id);
    setNamesText("");
    setExistingClassMode("merge");
    setClassNameEditedManually(false);
    setHasUnsavedVaultChanges(true);
    showStatus({ type: "ok", text: feedbackText });
  };

  const applyBatchMultiClassImport = (
    groups: ParsedClassRosterGroup[],
    sourceLabel: string,
    strippedEmailsCount: number
  ) => {
    if (!groups || groups.length === 0) return;
    const schoolYear = schoolYearInput || getDefaultSchoolYear();
    const nextRosters = [...rosters];
    const newlyCreated: ZeroPiiClassRoster[] = [];
    let createdClasses = 0;
    let updatedClasses = 0;
    let totalAddedStudents = 0;
    let firstTouchedId = "";

    for (const group of groups) {
      const normClass = normalizeClassLabel(group.className);
      if (!normClass || group.names.length === 0) continue;
      const existingIdx = nextRosters.findIndex(
        (r) => normalizeClassLabel(r.className) === normClass
      );
      if (existingIdx >= 0) {
        const merged = appendStudentsToClassRoster(
          nextRosters[existingIdx],
          group.names,
          schoolYear
        );
        nextRosters[existingIdx] = merged.roster;
        if (!firstTouchedId) firstTouchedId = merged.roster.id;
        if (merged.addedCount > 0) {
          updatedClasses += 1;
          totalAddedStudents += merged.addedCount;
        }
      } else {
        const created = generateClassRoster(normClass, group.names, null, schoolYear);
        newlyCreated.push(created);
        if (!firstTouchedId) firstTouchedId = created.id;
        createdClasses += 1;
        totalAddedStudents += created.entries.length;
      }
    }

    onChangeRosters(sortZeroPiiRostersByClass([...nextRosters, ...newlyCreated]));
    if (firstTouchedId) setSelectedRosterId(firstTouchedId);
    setPendingMultiClassImport(null);
    setNamesText("");
    setClassNameEditedManually(false);
    setHasUnsavedVaultChanges(true);

    const emailNote =
      strippedEmailsCount > 0
        ? ` (${strippedEmailsCount} email scartate automaticamente in locale per Zero-PII)`
        : "";
    const summaryParts: string[] = [];
    if (createdClasses > 0) summaryParts.push(`${createdClasses} nuove classi create`);
    if (updatedClasses > 0) summaryParts.push(`${updatedClasses} classi aggiornate senza alterare i codici esistenti`);
    if (summaryParts.length === 0) {
      showStatus({
        type: "ok",
        text: `Tutti gli alunni presenti in "${sourceLabel}" erano già registrati nelle rispettive classi (nessuna modifica).`,
      });
      return;
    }
    showStatus({
      type: "ok",
      text: `Importazione multi-classe completata da "${sourceLabel}": ${summaryParts.join(", ")} (+${totalAddedStudents} alunni)${emailNote}. Ora vai su "2. File Chiave Cifrato" per salvare un'unica chiave .zeropii.json per tutte le classi!`,
    });
  };

  const handleRosterFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setStatusMsg(null);
    setPendingMultiClassImport(null);
    setImportingRosterDoc(true);
    try {
      const extracted = await extractTextFromRosterFile(file);
      const multi = parseStudentRostersByClass(extracted.text);

      // Multi-class document (e.g. a single Word DOC/DOCX or CSV with all classes, names, and emails)
      if (multi.classes.length >= 2) {
        setNamesText("");
        setClassNameEditedManually(false);
        setPendingMultiClassImport({
          sourceLabel: file.name,
          classes: multi.classes,
          strippedEmailsCount: multi.strippedEmailsCount,
        });
        const totalDetected = multi.classes.reduce((acc, c) => acc + c.names.length, 0);
        const emailSuffix =
          multi.strippedEmailsCount > 0
            ? ` · ${multi.strippedEmailsCount} email ignorate automaticamente`
            : "";
        showStatus({
          type: "ok",
          text: `Rilevate ${multi.classes.length} classi (${totalDetected} alunni${emailSuffix}) in locale da "${file.name}". Clicca "Genera Codici Anonimi" per crearle tutte insieme.`,
        });
        return;
      }

      // Single class with explicit heading or class column (tolerating school letterhead lines above the heading)
      if (
        multi.classes.length === 1 &&
        multi.classes[0].names.length > 0 &&
        multi.unassignedNames.length <= Math.max(6, Math.floor(multi.classes[0].names.length / 2))
      ) {
        const single = multi.classes[0];
        setClassNameInput(single.className);
        setNamesText(single.names.join("\n"));
        const emailSuffix =
          multi.strippedEmailsCount > 0
            ? `, ${multi.strippedEmailsCount} email rimosse`
            : "";
        showStatus({
          type: "ok",
          text: `Caricati ${single.names.length} alunni per la classe ${single.className} da "${file.name}" (elaborazione locale${emailSuffix}). Controlla l'elenco e clicca Genera Codici Anonimi.`,
        });
        return;
      }

      // Flat single-class roster (fallback)
      const cleaned = parseStudentNamesList(extracted.text);
      if (cleaned.length === 0) {
        showStatus({
          type: "err",
          text: `Nessun nominativo valido trovato in "${file.name}". Controlla che ci sia un alunno per riga (o una tabella Cognome / Nome / Email).`,
        });
        return;
      }
      setNamesText(cleaned.join("\n"));

      // Infer class from Word page header or filename if the class input is still empty
      let activeClass = normalizeClassLabel(classNameInput);
      if (!activeClass && extracted.headerText) {
        const fromHeader = parseStudentRostersByClass(`${extracted.headerText}\nStudente Segnaposto`);
        if (fromHeader.classes.length === 1 && fromHeader.classes[0].className) {
          activeClass = fromHeader.classes[0].className;
          setClassNameInput(activeClass);
        }
      }
      if (!activeClass) {
        const inferredFromFile = inferClassNameFromFilename(file.name);
        if (inferredFromFile) {
          activeClass = inferredFromFile;
          setClassNameInput(inferredFromFile);
        }
      }

      const emailSuffix =
        multi.strippedEmailsCount > 0
          ? ` ed email scartate (${multi.strippedEmailsCount})`
          : "";
      showStatus({
        type: "ok",
        text: activeClass
          ? `Caricati ${cleaned.length} alunni per la classe ${activeClass} da "${file.name}" (intestazioni filtrate${emailSuffix}). Controlla l'elenco e clicca Genera Codici Anonimi.`
          : `Caricati ${cleaned.length} alunni in locale da "${file.name}" (intestazioni filtrate${emailSuffix}). Nessuna intestazione classe riconosciuta (es. "Classe 3B"): inserisci la Classe / Sezione in alto a sinistra e clicca Genera Codici Anonimi.`,
      });
      if (!activeClass) {
        window.setTimeout(() => classNameInputRef.current?.focus(), 60);
      }
    } catch (err: any) {
      showStatus({
        type: "err",
        text:
          err?.message ||
          "Impossibile leggere il file selezionato. Riprova con un file DOCX, DOC, CSV o TXT.",
      });
    } finally {
      setImportingRosterDoc(false);
    }
  };

  const handleAddSingleStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoster) return;
    setStatusMsg(null);
    const parsed = parseStudentNamesList(singleStudentName);
    if (parsed.length === 0) {
      setStatusMsg({ type: "err", text: "Inserisci almeno Cognome e Nome (min. 2 caratteri)." });
      return;
    }
    const { roster: updated, addedCount } = appendStudentsToClassRoster(selectedRoster, parsed);
    if (addedCount === 0) {
      setStatusMsg({ type: "err", text: `Nominativo già presente nella classe ${selectedRoster.className}.` });
      return;
    }
    onChangeRosters(rosters.map((r) => (r.id === selectedRoster.id ? updated : r)));
    setSingleStudentName("");
    setHasUnsavedVaultChanges(true);
    const lastAdded = updated.entries[updated.entries.length - 1];
    setStatusMsg({
      type: "ok",
      text: `Aggiunto ${lastAdded?.fullName || "alunno"} con codice ${lastAdded?.code || ""}. Esporta il file chiave aggiornato!`,
    });
  };

  const handleDeleteRoster = (id: string) => {
    const next = rosters.filter((r) => r.id !== id);
    onChangeRosters(next);
    if (selectedRosterId === id) {
      setSelectedRosterId(next[0]?.id || "");
    }
    setConfirmDeleteRosterId(null);
    setEditingEntryCode(null);
    setHasUnsavedVaultChanges(next.length > 0);
    setStatusMsg({ type: "ok", text: "Classe rimossa dalla sessione locale." });
  };

  const handleSaveEntryRename = (rosterId: string, code: string) => {
    const cleaned = editingEntryName.replace(/\s+/g, " ").trim().slice(0, 120);
    if (cleaned.length < 2) {
      setStatusMsg({ type: "err", text: "Inserisci un nominativo valido (almeno 2 caratteri)." });
      return;
    }
    const targetRoster = rosters.find((r) => r.id === rosterId);
    const cleanedLower = cleaned.toLowerCase();
    const duplicate = targetRoster?.entries.find(
      (e) => e.code !== code && e.fullName.trim().toLowerCase() === cleanedLower
    );
    if (duplicate) {
      setStatusMsg({
        type: "err",
        text: `Il nominativo "${cleaned}" è già assegnato al codice ${duplicate.code} in questa classe.`,
      });
      return;
    }
    const next = rosters.map((r) =>
      r.id === rosterId
        ? {
            ...r,
            updatedAt: new Date().toISOString(),
            entries: r.entries.map((e) => (e.code === code ? { ...e, fullName: cleaned } : e)),
          }
        : r
    );
    onChangeRosters(next);
    setEditingEntryCode(null);
    setEditingEntryName("");
    setHasUnsavedVaultChanges(true);
    setStatusMsg({
      type: "ok",
      text: `Nominativo aggiornato per il codice ${code} (il codice stampato sul talloncino resta invariato).`,
    });
  };

  const handleCopyEntryCode = async (code: string) => {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopiedEntryCode(code);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedEntryCode(null), 1600);
    } else {
      setStatusMsg({ type: "err", text: `Copia manuale codice: ${code}` });
    }
  };

  const handleRemoveEntry = (rosterId: string, code: string) => {
    const next = rosters.map((r) =>
      r.id === rosterId
        ? { ...r, updatedAt: new Date().toISOString(), entries: r.entries.filter((e) => e.code !== code) }
        : r
    );
    onChangeRosters(next);
    if (editingEntryCode === code) {
      setEditingEntryCode(null);
      setEditingEntryName("");
    }
    setHasUnsavedVaultChanges(true);
  };

  const handleDownloadSlips = (roster: ZeroPiiClassRoster) => {
    const html = buildPrintableCodeSlipsHtml(roster);
    const safeClass = roster.className.replace(/[^A-Za-z0-9_-]/g, "_");
    triggerDownload(html, `talloncini_zeropii_${safeClass}.html`, "text/html;charset=utf-8");
    showStatus({
      type: "ok",
      text: `Talloncini A4 scaricati per ${roster.className}. Apri il file sul tuo PC per stamparli e consegnarli in classe.`,
    });
  };

  const handleDownloadAllSlips = () => {
    const nonEmpty = rosters.filter((r) => (r.entries?.length || 0) > 0);
    if (nonEmpty.length === 0) return;
    if (nonEmpty.length === 1) {
      handleDownloadSlips(nonEmpty[0]);
      return;
    }
    const html = buildPrintableCodeSlipsForAllClassesHtml(nonEmpty);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const count = nonEmpty.reduce((acc, r) => acc + r.entries.length, 0);
    triggerDownload(
      html,
      `talloncini_zeropii_tutte_le_classi_${dateStamp}.html`,
      "text/html;charset=utf-8"
    );
    showStatus({
      type: "ok",
      text: `Talloncini A4 scaricati per tutte le ${nonEmpty.length} classi (${count} alunni, ogni classe su una pagina separata). Apri il file sul tuo PC per stamparli.`,
    });
  };

  const handleExportVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (rosters.length === 0) {
      setStatusMsg({ type: "err", text: "Crea prima almeno una classe con codici anonimi." });
      return;
    }
    if (exportPass.length < 6) {
      setStatusMsg({ type: "err", text: "La password locale deve avere almeno 6 caratteri." });
      return;
    }
    if (exportPass !== exportPassConfirm) {
      setStatusMsg({ type: "err", text: "Le due password non coincidono." });
      return;
    }
    setExporting(true);
    try {
      const encryptedJson = await encryptZeroPiiVault(rosters, exportPass);
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerDownload(encryptedJson, `chiave_zeropii_${dateStamp}.zeropii.json`, "application/json;charset=utf-8");
      setExportPass("");
      setExportPassConfirm("");
      setHasUnsavedVaultChanges(false);
      setStatusMsg({
        type: "ok",
        text: "File chiave cifrato AES-256-GCM scaricato! Custodiscilo sul tuo PC o Drive d'istituto: nessun dato è stato inviato al cloud.",
      });
    } catch (err: any) {
      setStatusMsg({ type: "err", text: err?.message || "Errore durante la cifratura del file chiave." });
    } finally {
      setExporting(false);
    }
  };

  const handleImportFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImportFileName("");
      setImportFileText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setStatusMsg({
        type: "err",
        text: "Il file selezionato supera 2 MB e non sembra un file chiave .zeropii.json valido.",
      });
      return;
    }
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setImportFileText(String(reader.result || ""));
      setStatusMsg(null);
    };
    reader.onerror = () => {
      setImportFileText("");
      setStatusMsg({
        type: "err",
        text: "Impossibile leggere il file selezionato. Riprova o verifica i permessi del file.",
      });
    };
    reader.readAsText(file);
  };

  const handleImportVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!importFileText) {
      setStatusMsg({ type: "err", text: "Seleziona prima un file .zeropii.json dal tuo computer." });
      return;
    }
    if (!importPass) {
      setStatusMsg({ type: "err", text: "Inserisci la password con cui avevi cifrato il file." });
      return;
    }
    setImporting(true);
    try {
      const payload = await decryptZeroPiiVault(importFileText, importPass);
      const sortedLoaded = sortZeroPiiRostersByClass(payload.rosters);
      onChangeRosters(sortedLoaded);
      if (sortedLoaded[0]?.id) {
        setSelectedRosterId(sortedLoaded[0].id);
      }
      setImportPass("");
      setImportFileText("");
      setImportFileName("");
      setHasUnsavedVaultChanges(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      const count = payload.rosters.reduce((acc, r) => acc + (r.entries?.length || 0), 0);
      setStatusMsg({
        type: "ok",
        text: `Chiave locale sbloccata! ${payload.rosters.length} classi (${count} alunni) decodificati SOLO sul tuo browser.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "err", text: err?.message || "Impossibile decifrare il file chiave." });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Gestione Registri Locali di Pseudonimizzazione"
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-[#DCE2EC] dark:border-white/[0.08] bg-slate-100 dark:bg-[#0C0F14] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-700 dark:text-blue-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-[#F3F5F8] flex flex-wrap items-center gap-2 tracking-tight">
                <span>Registri Locali di Pseudonimizzazione (Due Domini)</span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25">
                  D.M. 215/2026
                </span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#8E9AAE] mt-0.5 leading-relaxed">
                L'abbinamento <b className="text-slate-700 dark:text-[#C6D0DF]">Codice Anonimo ↔ Nome Cognome</b> resta esclusivamente nel tuo browser e nel file cifrato sul tuo PC: <b className="text-slate-700 dark:text-[#C6D0DF]">zero nomi ed email nel cloud</b>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors cursor-pointer"
            aria-label="Chiudi finestra Pseudonimizzazione"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar + Tabs */}
        <div className="px-5 pt-4 pb-3 border-b border-[#DCE2EC] dark:border-white/[0.08] bg-slate-100/80 dark:bg-[#0C0F14]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("rosters")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "rosters" ? "bg-slate-100 dark:bg-[#1B222D] text-slate-900 dark:text-[#F3F5F8] border border-blue-500/35" : "text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-transparent"
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>1. Classi e Talloncini ({rosters.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("vault")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "vault" ? "bg-slate-100 dark:bg-[#1B222D] text-slate-900 dark:text-[#F3F5F8] border border-[#818CF8]/45" : "text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-transparent"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
              <span>2. File Chiave Cifrato (.zeropii.json)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            {rosters.length > 0 ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-semibold">
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{totalStudents} alunni decodificati in locale</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearLocalKey();
                    setHasUnsavedVaultChanges(false);
                    setStatusMsg({ type: "ok", text: "Chiave locale rimossa dalla memoria del browser." });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-semibold transition-colors cursor-pointer"
                  title="Pulisci i nomi dalla memoria del browser prima di lasciare il PC"
                >
                  <Lock className="w-3 h-3 inline mr-1" />
                  Blocca PC
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-600 dark:text-slate-400 border border-[#DCE2EC] dark:border-white/10">
                <Lock className="w-3.5 h-3.5" />
                <span>Nessuna chiave locale caricata</span>
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        <div ref={modalBodyRef} className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {hasUnsavedVaultChanges && rosters.length > 0 && (
            <div className="p-3 rounded-xl border bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <b>Modifiche non ancora esportate:</b> salva ora il file chiave cifrato <code>.zeropii.json</code> prima di chiudere la scheda, altrimenti i nuovi abbinamenti andranno persi.
                </span>
              </div>
              {activeTab !== "vault" && (
                <button
                  type="button"
                  onClick={() => setActiveTab("vault")}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 border border-amber-400/40 font-bold text-[11px] transition-colors cursor-pointer shrink-0"
                >
                  Esporta Chiave Ora
                </button>
              )}
            </div>
          )}

          {statusMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                statusMsg.type === "ok"
                  ? "bg-blue-500/10 border-blue-500/30 text-blue-800 dark:text-blue-200"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200"
              }`}
            >
              {statusMsg.type === "ok" ? (
                <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {activeTab === "rosters" ? (
            <div className="space-y-5">
              {/* Generator form */}
              <form
                onSubmit={handleGenerateRoster}
                className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crea o aggiorna i codici anonimi di una classe</span>
                  </h3>
                  <span className="text-[10px] text-slate-600 dark:text-slate-400">100% elaborazione locale nel browser</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      Classe / Sezione *
                    </label>
                    <input
                      ref={classNameInputRef}
                      type="text"
                      aria-label="Classe o sezione del registro Zero-PII"
                      value={classNameInput}
                      onChange={(e) => {
                        setClassNameInput(e.target.value);
                        setClassNameEditedManually(e.target.value.trim().length > 0);
                      }}
                      onBlur={() => {
                        const n = normalizeClassLabel(classNameInput);
                        if (n) setClassNameInput(n);
                      }}
                      placeholder={
                        pendingMultiClassImport
                          ? `${pendingMultiClassImport.classes.length} classi dal file`
                          : "es. 3B"
                      }
                      maxLength={30}
                      className={`w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border text-xs text-slate-900 dark:text-white font-mono uppercase focus:border-blue-400 outline-none ${
                        !pendingMultiClassImport &&
                        !pastedMultiClassPreview &&
                        parsedNamesPreviewCount > 0 &&
                        normalizeClassLabel(classNameInput).length < 2
                          ? "border-amber-400/70 ring-1 ring-amber-400/35"
                          : "border-[#DCE2EC] dark:border-white/10"
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      Anno Scolastico
                    </label>
                    <input
                      type="text"
                      aria-label="Anno scolastico del registro Zero-PII"
                      value={schoolYearInput}
                      onChange={(e) => setSchoolYearInput(e.target.value)}
                      placeholder="2026/2027"
                      maxLength={20}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/10 text-xs text-slate-900 dark:text-white focus:border-blue-400 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">
                      Elenco alunni (incolla da Argo / ClasseViva / Excel oppure importa CSV / TXT / DOC / DOCX)
                    </label>
                    <div className="flex items-center gap-2">
                      {parsedNamesPreviewCount > 0 && (
                        <span className="text-[10px] font-mono text-blue-700 dark:text-blue-300">
                          {parsedNamesPreviewCount} {parsedNamesPreviewCount === 1 ? "alunno rilevato" : "alunni rilevati"}
                        </span>
                      )}
                      <input
                        ref={rosterCsvInputRef}
                        type="file"
                        aria-label="Importa elenco studenti da file locale"
                        accept=".csv,.txt,.tsv,.doc,.docx,.odt,.rtf,text/csv,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={(e) => void handleRosterFileImport(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={importingRosterDoc}
                        onClick={() => rosterCsvInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#131820] hover:bg-slate-900/[0.07] dark:hover:bg-white/[0.08] disabled:opacity-50 border border-[#DCE2EC] dark:border-white/10 text-[10px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Carica localmente un file CSV, TXT, DOC o DOCX (anche multi-classe con email: elaborazione 100% locale nel browser)"
                      >
                        <Upload className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                        <span>{importingRosterDoc ? "Lettura locale..." : "Importa CSV / TXT / DOC"}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    aria-label="Elenco nomi studenti da pseudonimizzare"
                    rows={5}
                    value={namesText}
                    onChange={(e) => {
                      setNamesText(e.target.value);
                      if (pendingMultiClassImport) setPendingMultiClassImport(null);
                    }}
                    placeholder={"Bianchi Luca\nConti Sara\nRossi Marco\n(supporta file Word .doc/.docx, CSV/Excel e anche elenchi multi-classe con email, es. Classe 3B + Cognome Nome email@scuola.it)"}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/10 text-xs text-slate-900 dark:text-white focus:border-blue-400 outline-none resize-y font-sans"
                  />

                  {pendingMultiClassImport && (
                    <div className="mt-2.5 p-3 rounded-xl bg-blue-500/10 border border-blue-500/35 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-blue-800 dark:text-blue-200">
                          <b>Importazione multi-classe pronta</b> da <span className="font-mono text-blue-900 dark:text-blue-100">{pendingMultiClassImport.sourceLabel}</span>
                          {pendingMultiClassImport.strippedEmailsCount > 0 && (
                            <span className="text-[11px] text-blue-700 dark:text-blue-300/85">
                              {" "}· {pendingMultiClassImport.strippedEmailsCount} email escluse (Zero-PII)
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingMultiClassImport(null)}
                          className="text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          Annulla
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {pendingMultiClassImport.classes.map((grp) => (
                          <span
                            key={grp.className}
                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/30 text-[11px] font-mono text-blue-800 dark:text-blue-200"
                          >
                            {grp.className} ({grp.names.length})
                          </span>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-700 dark:text-slate-300">
                          Genera i codici per tutte le classi in un colpo solo (i codici già esistenti non vengono cambiati).
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            applyBatchMultiClassImport(
                              pendingMultiClassImport.classes,
                              pendingMultiClassImport.sourceLabel,
                              pendingMultiClassImport.strippedEmailsCount
                            )
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors cursor-pointer shrink-0"
                        >
                          Genera codici per tutte le {pendingMultiClassImport.classes.length} classi
                        </button>
                      </div>
                    </div>
                  )}

                  {!pendingMultiClassImport && pastedMultiClassPreview && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/30 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] text-blue-800 dark:text-blue-200">
                        Rilevate <b>{pastedMultiClassPreview.classes.length} classi</b> nel testo (
                        {pastedMultiClassPreview.classes.map((c) => `${c.className}: ${c.names.length}`).join(", ")}).
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          applyBatchMultiClassImport(
                            pastedMultiClassPreview.classes,
                            "testo incollato",
                            pastedMultiClassPreview.strippedEmailsCount
                          )
                        }
                        className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] transition-colors cursor-pointer shrink-0"
                      >
                        Genera tutte le {pastedMultiClassPreview.classes.length} classi
                      </button>
                    </div>
                  )}
                </div>

                {matchingExistingRoster && (
                  <div className="p-2.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/35 border border-blue-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-blue-800 dark:text-blue-200">
                      La classe <b>{matchingExistingRoster.className}</b> ha già {matchingExistingRoster.entries.length} alunni.
                    </span>
                    <div className="inline-flex rounded-lg bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/10 p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setExistingClassMode("merge")}
                        className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                          existingClassMode === "merge"
                            ? "bg-blue-500 text-white"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        Aggiungi (sicuro)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExistingClassMode("replace")}
                        className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                          existingClassMode === "replace"
                            ? "bg-amber-500 text-[#1C1104]"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        Sostituisci elenco
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {pendingMultiClassImport ? (
                      <span className="text-blue-700 dark:text-blue-300">
                        Pronte <b>{pendingMultiClassImport.classes.length} classi</b> dal file importato (i codici già esistenti non vengono modificati).
                      </span>
                    ) : !pastedMultiClassPreview &&
                      parsedNamesPreviewCount > 0 &&
                      normalizeClassLabel(classNameInput).length < 2 ? (
                      <span className="text-amber-700 dark:text-amber-300">
                        Inserisci la <b>Classe / Sezione</b> in alto a sinistra (es. 3B) per generare i codici.
                      </span>
                    ) : matchingExistingRoster && existingClassMode === "merge" ? (
                      "I nuovi nominativi verranno aggiunti in coda mantenendo tutti i codici già assegnati."
                    ) : (
                      "Se la classe esiste già, i codici degli studenti invariati vengono mantenuti automaticamente."
                    )}
                  </p>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    {pendingMultiClassImport
                      ? `Genera Codici Anonimi (${pendingMultiClassImport.classes.length} classi)`
                      : isPastedMultiClassActive && pastedMultiClassPreview
                      ? `Genera Codici Anonimi (${pastedMultiClassPreview.classes.length} classi)`
                      : matchingExistingRoster && existingClassMode === "merge"
                      ? `Aggiungi a ${matchingExistingRoster.className}`
                      : "Genera Codici Anonimi"}
                  </button>
                </div>
              </form>

              {/* Existing rosters list & preview */}
              {sortedRosters.length > 0 && (
                <div className="space-y-3">
                  {nonEmptyRosters.length >= 2 && (
                    <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/25 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-700 dark:text-slate-300">
                          <b className="text-slate-900 dark:text-white">{nonEmptyRosters.length} classi</b> pronte ({totalStudents} alunni · ogni classe su foglio A4 separato)
                        </span>
                        <button
                          type="button"
                          onClick={handleDownloadAllSlips}
                          className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Scarica Talloncini A4 (Tutte le {nonEmptyRosters.length} classi)</span>
                        </button>
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-500 dark:text-[#6F7B91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          aria-label="Cerca cognome, nome o codice tra tutte le classi"
                          value={globalSearch}
                          onChange={(e) => setGlobalSearch(e.target.value)}
                          placeholder={`Cerca rapidamente cognome, nome o codice tra tutte le ${sortedRosters.length} classi...`}
                          className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F3F5F8] placeholder:text-slate-400 dark:placeholder:text-[#6F7B91] focus:border-blue-500/50 outline-none"
                        />
                        {globalSearch && (
                          <button
                            type="button"
                            onClick={() => setGlobalSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-[#6F7B91] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            aria-label="Pulisci ricerca globale"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {globalSearch.trim().length > 0 && (
                        <div className="max-h-44 overflow-y-auto rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] divide-y divide-white/[0.05] bg-white dark:bg-[#131820]">
                          {globalSearchMatches.length === 0 ? (
                            <div className="px-3 py-3 text-center text-xs text-slate-600 dark:text-[#8E9AAE]">
                              Nessun alunno o codice trovato per &ldquo;{globalSearch.trim()}&rdquo;.
                            </div>
                          ) : (
                            globalSearchMatches.map((hit) => {
                              const isCopied = copiedEntryCode === hit.code;
                              return (
                                <div
                                  key={`${hit.rosterId}_${hit.code}`}
                                  className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02]"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyEntryCode(hit.code)}
                                      title="Copia codice anonimo"
                                      className="font-mono font-bold text-blue-700 dark:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/25 px-2 py-0.5 rounded-md shrink-0 tabular-nums inline-flex items-center gap-1 cursor-pointer transition-colors"
                                    >
                                      <span>{hit.code}</span>
                                      {isCopied ? (
                                        <Check className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5 opacity-60" />
                                      )}
                                    </button>
                                    <span className="text-slate-900 dark:text-[#F3F5F8] font-medium truncate">{hit.fullName}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedRosterId(hit.rosterId);
                                      setStudentSearch(hit.code);
                                      setGlobalSearch("");
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-900/[0.07] dark:hover:bg-white/[0.08] border border-[#DCE2EC] dark:border-white/10 text-[10px] font-mono font-bold text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer transition-colors"
                                    title={`Apri classe ${hit.className}`}
                                  >
                                    {hit.className}
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {sortedRosters.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setSelectedRosterId(r.id);
                          setStudentSearch("");
                          setConfirmDeleteRosterId(null);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          selectedRoster?.id === r.id
                            ? "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-500/40"
                            : "bg-slate-100 dark:bg-[#0C0F14] text-slate-600 dark:text-[#8E9AAE] border-[#DCE2EC] dark:border-white/[0.08] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                        }`}
                      >
                        {r.className} ({r.entries.length})
                      </button>
                    ))}
                  </div>

                  {selectedRoster && (
                    <div className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            Classe {selectedRoster.className} · {selectedRoster.entries.length} studenti
                          </h4>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            A.S. {selectedRoster.schoolYear} · Abbinamento attivo solo in questo browser
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadSlips(selectedRoster)}
                            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>
                              {rosters.length >= 2
                                ? `Talloncini A4 (${selectedRoster.className})`
                                : "Scarica Talloncini A4"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab("vault")}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.1] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                            <span>Salva Chiave Cifrata</span>
                          </button>
                          {confirmDeleteRosterId === selectedRoster.id ? (
                            <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-500/40">
                              <span className="text-[10px] font-semibold text-rose-800 dark:text-rose-200">Eliminare {selectedRoster.className}?</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteRoster(selectedRoster.id)}
                                className="px-2 py-0.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-[#0C0F14] text-[10px] font-bold cursor-pointer transition-colors"
                              >
                                Sì
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRosterId(null)}
                                className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] text-[10px] font-semibold cursor-pointer transition-colors"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRosterId(selectedRoster.id)}
                              className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
                              title="Rimuovi classe dalla sessione locale"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <form onSubmit={handleAddSingleStudent} className="flex items-center gap-2">
                        <input
                          type="text"
                          aria-label="Nome del nuovo alunno da aggiungere alla classe"
                          value={singleStudentName}
                          onChange={(e) => setSingleStudentName(e.target.value)}
                          placeholder={`Aggiungi un nuovo alunno a ${selectedRoster.className} (es. Verdi Marco)...`}
                          maxLength={120}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Aggiungi</span>
                        </button>
                      </form>

                      {selectedRoster.entries.length > 8 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-500 dark:text-[#6F7B91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            aria-label="Cerca alunno o codice nella classe selezionata"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder={`Cerca alunno o codice in ${selectedRoster.className}...`}
                            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F3F5F8] placeholder:text-slate-400 dark:placeholder:text-[#6F7B91] focus:border-blue-500/50 outline-none"
                          />
                        </div>
                      )}

                      <div className="max-h-56 overflow-y-auto rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] divide-y divide-white/[0.05] bg-white dark:bg-[#131820]">
                        {(() => {
                          const q = studentSearch.trim().toLowerCase();
                          const visibleEntries = q
                            ? selectedRoster.entries.filter(
                                (e) =>
                                  e.fullName.toLowerCase().includes(q) ||
                                  e.code.toLowerCase().includes(q)
                              )
                            : selectedRoster.entries;
                          if (visibleEntries.length === 0) {
                            return (
                              <div className="px-3 py-4 text-center text-xs text-slate-600 dark:text-[#8E9AAE]">
                                Nessun alunno corrisponde a &ldquo;{studentSearch.trim()}&rdquo;.
                              </div>
                            );
                          }
                          return visibleEntries.map((entry) => {
                            const isEditing = editingEntryCode === entry.code;
                            const isCopied = copiedEntryCode === entry.code;
                            return (
                              <div
                                key={entry.code}
                                className="px-3 py-2 flex items-center justify-between gap-2.5 text-xs hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02]"
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyEntryCode(entry.code)}
                                    title="Copia codice anonimo negli appunti"
                                    className="font-mono font-bold text-blue-700 dark:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/25 px-2 py-0.5 rounded-md shrink-0 tabular-nums inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  >
                                    <span>{entry.code}</span>
                                    {isCopied ? (
                                      <Check className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                                    ) : (
                                      <Copy className="w-2.5 h-2.5 opacity-60" />
                                    )}
                                  </button>
                                  {isEditing ? (
                                    <input
                                      type="text"
                                      aria-label="Modifica nominativo studente"
                                      value={editingEntryName}
                                      onChange={(e) => setEditingEntryName(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          handleSaveEntryRename(selectedRoster.id, entry.code);
                                        }
                                      }}
                                      maxLength={120}
                                      autoFocus
                                      className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/45 text-xs text-slate-900 dark:text-[#F3F5F8] outline-none"
                                    />
                                  ) : (
                                    <span className="text-slate-900 dark:text-[#F3F5F8] font-medium truncate">{entry.fullName}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {isEditing ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveEntryRename(selectedRoster.id, entry.code)}
                                        className="p-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 cursor-pointer"
                                        title="Salva nominativo"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingEntryCode(null);
                                          setEditingEntryName("");
                                        }}
                                        className="p-1 rounded-lg text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] cursor-pointer"
                                        title="Annulla modifica"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingEntryCode(entry.code);
                                          setEditingEntryName(entry.fullName);
                                        }}
                                        className="text-slate-500 dark:text-[#6F7B91] hover:text-[#4338CA] dark:hover:text-[#818CF8] p-1 cursor-pointer transition-colors"
                                        title="Correggi nominativo mantenendo lo stesso codice"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveEntry(selectedRoster.id, entry.code)}
                                        className="text-slate-500 dark:text-[#6F7B91] hover:text-rose-400 p-1 cursor-pointer transition-colors"
                                        title="Rimuovi studente"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Export Encrypted Vault */}
              <form
                onSubmit={handleExportVault}
                className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] space-y-3"
              >
                <div className="flex items-center gap-2 text-[#4338CA] dark:text-[#818CF8] font-bold text-xs uppercase tracking-wider">
                  <Download className="w-4 h-4" />
                  <span>Salva File Chiave Cifrato</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
                  Esporta tutte le classi create ({rosters.length} classi, {totalStudents} studenti) in un file <b className="text-slate-700 dark:text-[#C6D0DF]">AES-256-GCM</b> protetto da password. Conservalo sul tuo PC o Drive scolastico.
                </p>
                <div className="space-y-2">
                  <input
                    type="password"
                    aria-label="Password locale per cifrare il file chiave"
                    value={exportPass}
                    onChange={(e) => setExportPass(e.target.value)}
                    placeholder="Password locale (min. 6 caratteri)"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none"
                  />
                  <input
                    type="password"
                    aria-label="Conferma password per file chiave"
                    value={exportPassConfirm}
                    onChange={(e) => setExportPassConfirm(e.target.value)}
                    placeholder="Conferma password"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={exporting || rosters.length === 0}
                  className="w-full py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-40 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {exporting ? "Cifratura in corso..." : "Scarica File .zeropii.json"}
                </button>
              </form>

              {/* Import Encrypted Vault */}
              <form
                onSubmit={handleImportVault}
                className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/25 space-y-3"
              >
                <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-xs uppercase tracking-wider">
                  <Upload className="w-4 h-4" />
                  <span>Carica File Chiave dal PC</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
                  Carica il tuo file <code className="font-mono text-slate-700 dark:text-[#C6D0DF]">.zeropii.json</code> per decodificare automaticamente i nomi degli alunni nel Monitor Live, nelle Consegne, nei PDF e nel CSV per il registro.
                </p>
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    aria-label="Seleziona file chiave Zero-PII da importare"
                    accept=".json,.zeropii.json,application/json"
                    onChange={handleImportFileSelect}
                    className="block w-full text-[11px] text-slate-700 dark:text-[#C6D0DF] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#161D2C] file:text-blue-300 hover:file:bg-[#242D3B] cursor-pointer"
                  />
                  {importFileName && (
                    <p className="text-[10px] text-blue-700 dark:text-blue-300 font-mono truncate">File: {importFileName}</p>
                  )}
                  <input
                    type="password"
                    aria-label="Password per decifrare il file chiave importato"
                    value={importPass}
                    onChange={(e) => setImportPass(e.target.value)}
                    placeholder="Password del file chiave"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F3F5F8] focus:border-blue-500/50 outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={importing || !importFileText}
                  className="w-full py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-40 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {importing ? "Decifratura in corso..." : "Sblocca Nomi Solo in Locale"}
                </button>
              </form>
            </div>
          )}

          {/* Architecture reminder */}
          <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-500/20 flex items-start gap-2.5 text-[11px] text-blue-900 dark:text-blue-100/90 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              <b>Architettura a Due Domini (D.M. 215/2026):</b> il file <code>.zeropii.json</code> viene cifrato e decifrato interamente nel tuo browser tramite Web Crypto API (AES-256-GCM) e <b>non viene mai trasmesso</b> al server né a Firestore. Quando chiudi la scheda o clicchi <i>Blocca PC</i>, i nomi spariscono dalla memoria del dispositivo.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ZeroPiiRosterModal;
