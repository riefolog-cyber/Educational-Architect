import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  FileUp,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  FileText,
  Trash2,
  Link2,
  Loader2,
  ClipboardPaste,
  Image as ImageIcon
} from "lucide-react";
import { parseGoogleFormsImport, type GoogleFormsImportResult } from "../utils/googleFormsImport";
import {
  buildExamFromLinkedForm,
  extractEditorFormIdFromUrl,
  normalizeQuestionImage,
  type LinkedFormPayload,
  type LinkedFormQuestion
} from "../utils/googleFormsLink";
import { compressImageSource, fileToExamImage } from "../utils/imageData";
import { validateExamKeysForLaunch } from "../utils/examSecurity";
import { safeParseJson } from "../utils";
import { fetchWithAuthRetry } from "../utils/networkResilience";
import { getAuthHeaders } from "../firebase";
import {
  connectGoogleFormsAccount,
  getCachedGoogleFormsSession,
  clearCachedGoogleFormsSession,
} from "../utils/googleFormsAuth";

interface GoogleFormsImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyExam: (examJson: string, title: string) => void;
  defaultTitle?: string;
}

function kindBadgeLabel(q: LinkedFormQuestion): string {
  if (q.kind === "grid") return "Griglia";
  if (q.kind === "scale") return "Scala";
  if (q.kind === "checkbox" || q.choiceType === "CHECKBOX") return "Caselle";
  if (q.choiceType === "DROP_DOWN") return "Menu a tendina";
  if (q.kind === "mc") return "Scelta multipla";
  if (q.inputType === "date" || q.inputType === "datetime") return "Data";
  if (q.inputType === "time") return "Ora";
  if (q.shortAnswer) return "Testo breve";
  return "Paragrafo";
}

/** The Web App /exec URL survives page reloads inside this browser only. */
const SCRIPT_URL_STORAGE_KEY = "educational-architect.forms-webapp-url";

/** Max CSV/TXT upload size (5 MB) to keep FileReader responsive in the browser. */
const MAX_CSV_UPLOAD_BYTES = 5 * 1024 * 1024;

function letter(index: number) {
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

export default function GoogleFormsImportModal({
  isOpen,
  onClose,
  onApplyExam,
  defaultTitle
}: GoogleFormsImportModalProps) {
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GoogleFormsImportResult | null>(null);

  const [link, setLink] = useState("");
  const [linked, setLinked] = useState<LinkedFormPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [loadingLink, setLoadingLink] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [onlyUnkeyedFilter, setOnlyUnkeyedFilter] = useState(false);
  const [googleSession, setGoogleSession] = useState<{ accessToken: string; email: string } | null>(() =>
    getCachedGoogleFormsSession()
  );

  const [scriptUrl, setScriptUrl] = useState(() => {
    try {
      return localStorage.getItem(SCRIPT_URL_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [loadingScript, setLoadingScript] = useState(false);

  // Figura della domanda: il file scelto viene compresso e appeso alla domanda
  // indicata (serve per le immagini messe DENTRO la domanda su Google Moduli,
  // che lo script non può leggere).
  const [imageTarget, setImageTarget] = useState<string | null>(null);
  const [uploadingImageId, setUploadingImageId] = useState<string | null>(null);
  const imageBusy = uploadingImageId !== null;

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const csvReaderRef = useRef<FileReader | null>(null);
  const isOpenRef = useRef(isOpen);
  const linkedSeqRef = useRef(0);

  const abortCsvReader = () => {
    if (csvReaderRef.current) {
      try {
        csvReaderRef.current.abort();
      } catch {}
      csvReaderRef.current = null;
    }
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (!isOpen) {
      linkedSeqRef.current++;
      abortCsvReader();
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      setLoadingLink(false);
      setLoadingGoogle(false);
      setConnectingGoogle(false);
      setLoadingScript(false);
      setUploadingImageId(null);
      setOnlyUnkeyedFilter(false);
      return;
    }
    setGoogleSession(getCachedGoogleFormsSession());
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      isOpenRef.current = false;
      abortCsvReader();
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
    };
  }, []);

  const resultKeyAudit = useMemo(
    () => (result ? validateExamKeysForLaunch(safeParseJson(result.examJson)) : null),
    [result]
  );

  const choiceQuestions = useMemo(
    () =>
      linked
        ? linked.questions.filter((q) => (q.kind === "mc" || q.kind === "checkbox") && q.options.length >= 2)
        : [],
    [linked]
  );

  const keyedChoiceCount = useMemo(
    () =>
      choiceQuestions.filter((q) => {
        const idx = answers[q.id];
        return typeof idx === "number" && idx >= 0 && idx < q.options.length;
      }).length,
    [choiceQuestions, answers]
  );

  if (!isOpen) return null;

  /** Le immagini importate vengono ricodificate a lotti limitati: evita picchi di memoria/canvas su moduli ricchi di figure. */
  const withCompressedImages = async (form: LinkedFormPayload): Promise<LinkedFormPayload> => {
    const questions = [...form.questions];
    const IMAGE_BATCH_SIZE = 4;
    for (let i = 0; i < questions.length; i += IMAGE_BATCH_SIZE) {
      const slice = questions.slice(i, i + IMAGE_BATCH_SIZE);
      const processed = await Promise.all(
        slice.map(async (q) => {
          if (!q.image) return q;
          const safe = normalizeQuestionImage(await compressImageSource(q.image));
          if (!safe) {
            const { image: _dropped, ...rest } = q;
            return rest as LinkedFormQuestion;
          }
          return { ...q, image: safe };
        })
      );
      for (let j = 0; j < processed.length; j++) {
        questions[i + j] = processed[j];
      }
    }
    return { ...form, questions };
  };

  const pickImageFor = (questionId: string) => {
    setImageTarget(questionId);
    imageInputRef.current?.click();
  };

  const handleImageChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const target = imageTarget;
    setImageTarget(null);
    if (!file || !target) return;
    const seqAtStart = linkedSeqRef.current;
    setUploadingImageId(target);
    setError(null);
    setResult(null);
    try {
      const src = await fileToExamImage(file);
      if (!isOpenRef.current || linkedSeqRef.current !== seqAtStart) return;
      setLinked((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((q) => (q.id === target ? { ...q, image: src } : q))
            }
          : prev
      );
    } catch (err: any) {
      if (!isOpenRef.current || linkedSeqRef.current !== seqAtStart) return;
      setError(err?.message || "Immagine non importata.");
    } finally {
      if (isOpenRef.current && linkedSeqRef.current === seqAtStart) {
        setUploadingImageId(null);
      }
    }
  };

  const removeImage = (questionId: string) => {
    setResult(null);
    setLinked((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q) => {
              if (q.id !== questionId) return q;
              const { image, ...rest } = q;
              return rest as LinkedFormQuestion;
            })
          }
        : prev
    );
  };

  /** Correct options already read automatically (Forms API / Apps Script). */
  const answersFromForm = (form: LinkedFormPayload): Record<string, number> => {
    const preFilled: Record<string, number> = {};
    form.questions.forEach((q) => {
      if (
        (q.kind === "mc" || q.kind === "checkbox") &&
        typeof q.correctIndex === "number" &&
        q.correctIndex >= 0 &&
        q.correctIndex < q.options.length
      ) {
        preFilled[q.id] = q.correctIndex;
      }
    });
    return preFilled;
  };

  const resetAll = () => {
    linkedSeqRef.current++;
    abortCsvReader();
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    setLoadingLink(false);
    setLoadingGoogle(false);
    setConnectingGoogle(false);
    setLoadingScript(false);
    setUploadingImageId(null);
    setOnlyUnkeyedFilter(false);
    setRawText("");
    setFileName(null);
    setError(null);
    setResult(null);
    setLinked(null);
    setAnswers({});
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setResult(null);
    if (file.size > MAX_CSV_UPLOAD_BYTES) {
      setError("Il file selezionato supera i 5 MB: riduci le dimensioni e riprova.");
      return;
    }
    abortCsvReader();
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    setLoadingLink(false);
    setLoadingScript(false);
    const seqAtStart = ++linkedSeqRef.current;
    const reader = new FileReader();
    csvReaderRef.current = reader;
    reader.onload = (event) => {
      if (csvReaderRef.current === reader) csvReaderRef.current = null;
      if (!isOpenRef.current || linkedSeqRef.current !== seqAtStart) return;
      const text = String(event.target?.result || "");
      if (!text.trim()) {
        setError("Il file selezionato è vuoto.");
        return;
      }
      setUploadingImageId(null);
      setRawText(text);
      setFileName(file.name);
      setLinked(null);
      setAnswers({});
    };
    reader.onerror = () => {
      if (csvReaderRef.current === reader) csvReaderRef.current = null;
      if (!isOpenRef.current || linkedSeqRef.current !== seqAtStart) return;
      setError("Impossibile leggere il file selezionato.");
    };
    reader.onabort = () => {
      if (csvReaderRef.current === reader) csvReaderRef.current = null;
    };
    reader.readAsText(file);
  };

  const readViaGoogleFormsApi = async (accessToken: string, formUrl: string) => {
    if (loadingLink || loadingScript || loadingGoogle) return;
    abortCsvReader();
    linkedSeqRef.current++;
    setUploadingImageId(null);
    setError(null);
    setResult(null);
    setLinked(null);
    setAnswers({});

    const value = formUrl.trim();
    if (!value) {
      setError("Apri il tuo modulo Google in modifica e incolla il link (docs.google.com/forms/d/…/edit).");
      return;
    }

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setLoadingGoogle(true);
    try {
      const response = await fetchWithAuthRetry(
        "/api/google/forms-direct",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ url: value, accessToken }),
        },
        getAuthHeaders,
        35_000,
        controller.signal
      );
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 401 && data?.authExpired) {
          clearCachedGoogleFormsSession();
          setGoogleSession(null);
        }
        throw new Error(data?.error || `Lettura da Google Forms non riuscita (errore ${response.status}).`);
      }
      const form: LinkedFormPayload | undefined = data?.form;
      if (!form || !Array.isArray(form.questions) || form.questions.length === 0) {
        throw new Error("Il modulo non contiene domande importabili.");
      }
      const compressed = await withCompressedImages(form);
      if (controller.signal.aborted || !isOpenRef.current) return;
      setLinked(compressed);
      setAnswers(answersFromForm(form));
    } catch (e: any) {
      if (e?.name === "AbortError" || controller.signal.aborted || !isOpenRef.current) return;
      setError(e?.message || "Lettura da Google Forms non riuscita.");
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        if (isOpenRef.current) setLoadingGoogle(false);
      }
    }
  };

  const handleConnectGoogleForms = async (autoReadCurrentLink = false) => {
    if (connectingGoogle || loadingGoogle || loadingLink || loadingScript) return;
    setError(null);
    setConnectingGoogle(true);
    try {
      const session = await connectGoogleFormsAccount();
      if (!isOpenRef.current) return;
      setGoogleSession(session);
      setConnectingGoogle(false);
      if (autoReadCurrentLink && link.trim()) {
        await readViaGoogleFormsApi(session.accessToken, link);
      }
    } catch (e: any) {
      if (!isOpenRef.current) return;
      const code = String(e?.code || "");
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setError("Accesso Google annullato. Riprova quando vuoi per collegare Google Forms.");
      } else if (code === "auth/popup-blocked") {
        setError("Il browser ha bloccato il popup di accesso Google: consenti i popup per questo sito e riprova.");
      } else if (code === "auth/unauthorized-domain") {
        setError(
          `Questo indirizzo (${window.location.hostname}) non è ancora tra i domini autorizzati del progetto Google/Firebase. Aggiungilo in Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setError(e?.message || "Impossibile collegare Google Forms. Riprova.");
      }
      setConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogleForms = () => {
    clearCachedGoogleFormsSession();
    setGoogleSession(null);
  };

  const handleGoogleDirectClick = async () => {
    const trimmed = link.trim();
    if (!trimmed) {
      setError("Apri il tuo modulo Google in modifica e incolla il link (docs.google.com/forms/d/…/edit).");
      return;
    }
    const idCheck = extractEditorFormIdFromUrl(trimmed);
    if (idCheck.ok === false) {
      const reason = "reason" in idCheck ? idCheck.reason : "invalid";
      if (reason === "responder_link" || reason === "short_link") {
        setError(
          "Hai incollato il link pubblico per gli studenti (/d/e/… o forms.gle). Per leggere soluzioni e immagini con Google Forms, apri il modulo in modifica e copia l'URL dalla barra del browser (docs.google.com/forms/d/…/edit), oppure premi «Leggi solo link pubblico»."
        );
        return;
      }
      setError(
        "Link del modulo Google non riconosciuto: apri il modulo in modifica e copia l'indirizzo docs.google.com/forms/d/…/edit dalla barra del browser."
      );
      return;
    }
    const existing = googleSession || getCachedGoogleFormsSession();
    if (existing) {
      await readViaGoogleFormsApi(existing.accessToken, trimmed);
      return;
    }
    await handleConnectGoogleForms(true);
  };

  const handleLinkRead = async () => {
    if (loadingLink || loadingScript || loadingGoogle) return;
    abortCsvReader();
    linkedSeqRef.current++;
    setUploadingImageId(null);
    setError(null);
    setResult(null);
    setLinked(null);
    setAnswers({});

    const value = link.trim();
    if (!value) {
      setError("Incolla il link del modulo Google (docs.google.com/forms/... oppure forms.gle/...).");
      return;
    }

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setLoadingLink(true);
    try {
      const response = await fetchWithAuthRetry(
        `/api/forms-import?url=${encodeURIComponent(value)}`,
        { headers: { Accept: "application/json" } },
        getAuthHeaders,
        35_000,
        controller.signal
      );
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        throw new Error(data?.error || `Lettura del modulo non riuscita (errore ${response.status}).`);
      }
      const form: LinkedFormPayload | undefined = data?.form;
      if (!form || !Array.isArray(form.questions) || form.questions.length === 0) {
        throw new Error("Il modulo non contiene domande importabili.");
      }
      const compressed = await withCompressedImages(form);
      if (controller.signal.aborted || !isOpenRef.current) return;
      setLinked(compressed);
      setAnswers(answersFromForm(form));
    } catch (e: any) {
      if (e?.name === "AbortError" || controller.signal.aborted || !isOpenRef.current) return;
      setError(e?.message || "Lettura del modulo non riuscita.");
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        if (isOpenRef.current) setLoadingLink(false);
      }
    }
  };

  const handleScriptRead = async () => {
    if (loadingLink || loadingScript || loadingGoogle || connectingGoogle) return;
    abortCsvReader();
    linkedSeqRef.current++;
    setUploadingImageId(null);
    setError(null);
    setResult(null);
    setLinked(null);
    setAnswers({});

    const app = scriptUrl.trim();
    if (!app) {
      setError("Incolla l'URL del Web App Apps Script (script.google.com/macros/s/…/exec).");
      return;
    }

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setLoadingScript(true);
    try {
      // Se il docente ha incollato anche il link del modulo nel campo principale,
      // l'app lo inoltra allo script (?form=ID) così uno standalone legge quel modulo.
      const formParam = link.trim();
      const suffix = formParam ? `&form=${encodeURIComponent(formParam)}` : "";
      const response = await fetchWithAuthRetry(
        `/api/forms-script?app=${encodeURIComponent(app)}${suffix}`,
        { headers: { Accept: "application/json" } },
        getAuthHeaders,
        35_000,
        controller.signal
      );
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        throw new Error(data?.error || `Lettura dallo script non riuscita (errore ${response.status}).`);
      }
      const form: LinkedFormPayload | undefined = data?.form;
      if (!form || !Array.isArray(form.questions) || form.questions.length === 0) {
        throw new Error("Lo script non ha restituito domande importabili.");
      }
      // Lettura riuscita: l'URL è valido, resta memorizzato per le prossime volte.
      try {
        localStorage.setItem(SCRIPT_URL_STORAGE_KEY, app);
      } catch {
        // Navigazione privata senza storage: funziona comunque, solo non memorizza.
      }
      const compressed = await withCompressedImages(form);
      if (controller.signal.aborted || !isOpenRef.current) return;
      setLinked(compressed);
      setAnswers(answersFromForm(form));
    } catch (e: any) {
      if (e?.name === "AbortError" || controller.signal.aborted || !isOpenRef.current) return;
      setError(e?.message || "Lettura dallo script non riuscita.");
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        if (isOpenRef.current) setLoadingScript(false);
      }
    }
  };

  const handleAnalyze = () => {
    setError(null);
    try {
      if (linked) {
        setResult(buildExamFromLinkedForm(linked, answers, { fallbackTitle: defaultTitle }));
        return;
      }
      setResult(parseGoogleFormsImport(rawText, { fallbackTitle: defaultTitle }));
    } catch (e: any) {
      setResult(null);
      setError(e?.message || "Importazione non riuscita.");
    }
  };

  const handleDirectImport = () => {
    if (!linked) {
      handleAnalyze();
      return;
    }
    setError(null);
    try {
      const built = buildExamFromLinkedForm(linked, answers, { fallbackTitle: defaultTitle });
      onApplyExam(built.examJson, built.title);
      setResult(null);
      onClose();
    } catch (e: any) {
      setResult(null);
      setError(e?.message || "Importazione non riuscita.");
    }
  };

  const handleApply = () => {
    if (!result) return;
    onApplyExam(result.examJson, result.title);
    setResult(null);
    onClose();
  };

  const toggleAnswer = (questionId: string, optionIndex: number) => {
    setResult(null);
    setAnswers((prev) => {
      const next = { ...prev };
      if (next[questionId] === optionIndex) next[questionId] = -1;
      else next[questionId] = optionIndex;
      return next;
    });
  };

  const clearAnswer = (questionId: string) => {
    setResult(null);
    setAnswers((prev) => ({
      ...prev,
      [questionId]: -1,
    }));
  };

  const clearAllAnswers = () => {
    if (!linked) return;
    setResult(null);
    setOnlyUnkeyedFilter(false);
    const cleared: Record<string, number> = {};
    linked.questions.forEach((q) => {
      if ((q.kind === "mc" || q.kind === "checkbox") && q.options.length >= 2) {
        cleared[q.id] = -1;
      }
    });
    setAnswers(cleared);
  };

  const unkeyedChoiceCount = choiceQuestions.length - keyedChoiceCount;
  const activeOnlyUnkeyed = onlyUnkeyedFilter && keyedChoiceCount > 0 && unkeyedChoiceCount > 0;

  const hasInput = !!linked || !!rawText.trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Importa da Google Moduli"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        {/* Header */}
        <div className="p-5 bg-slate-100 dark:bg-[#0C0F14] border-b border-[#DCE2EC] dark:border-white/[0.08] flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-2 tracking-tight">
              <FileUp className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              Importa da Google Moduli
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#8E9AAE] mt-1 leading-relaxed">
              Incolla il link del modulo: l&apos;app importa fedelmente sezioni, scelta multipla, caselle,
              menu a tendina, griglie, scale lineari, date, immagini e testi così come creati su Google Moduli.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi importazione Google Moduli"
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors cursor-pointer"
            title="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <input
            ref={imageInputRef}
            type="file"
            aria-label="Seleziona immagine da allegare al quesito"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleImageChosen}
            className="hidden"
          />

          {/* Primary path: Direct Google Forms import (private forms, answer keys, points & embedded images) */}
          <div className="rounded-2xl bg-slate-50/90 dark:bg-[#0C0F14]/50 border border-[#DCE2EC] dark:border-white/10 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] uppercase font-bold tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                Importazione diretta Google Forms (consigliata)
              </p>

              {googleSession ? (
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300 font-medium">
                    <CheckCircle2 className="w-3 h-3" />
                    {googleSession.email || "Google Forms connesso"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleConnectGoogleForms(false)}
                    disabled={connectingGoogle || loadingGoogle}
                    className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 underline cursor-pointer disabled:opacity-40"
                  >
                    Cambia account
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectGoogleForms}
                    disabled={connectingGoogle || loadingGoogle}
                    className="text-slate-500 hover:text-red-700 dark:hover:text-red-300 cursor-pointer disabled:opacity-40"
                  >
                    Scollega
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnectGoogleForms(false)}
                  disabled={connectingGoogle || loadingGoogle || loadingLink || loadingScript}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-[#1F1F1F] border border-slate-300 text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {connectingGoogle ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                  )}
                  <span>{connectingGoogle ? "Connessione…" : "Connetti Google Forms"}</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                aria-label="Link del modulo Google Forms da importare"
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setLinked(null);
                  setAnswers({});
                  setResult(null);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (googleSession) {
                      void handleGoogleDirectClick();
                    } else {
                      void handleLinkRead();
                    }
                  }
                }}
                placeholder="https://docs.google.com/forms/d/…/edit"
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-800 dark:text-slate-200 text-[11px] font-mono outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => void handleGoogleDirectClick()}
                disabled={loadingGoogle || connectingGoogle || loadingLink || loadingScript || !link.trim()}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {loadingGoogle || connectingGoogle ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileUp className="w-3.5 h-3.5" />
                )}
                {loadingGoogle
                  ? "Importo…"
                  : googleSession
                  ? "Importa con soluzioni"
                  : "Connetti e importa"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Apri il modulo su Google Moduli, copia il link <code className="text-slate-700 dark:text-slate-300">/forms/d/…/edit</code> dalla barra degli indirizzi e premi <b className="text-slate-800 dark:text-slate-200">{googleSession ? "Importa con soluzioni" : "Connetti e importa"}</b>: legge domande, risposte corrette, punteggi e immagini (anche di moduli privati).
              </p>
              <button
                type="button"
                onClick={() => void handleLinkRead()}
                disabled={loadingLink || loadingScript || loadingGoogle || !link.trim()}
                className="text-[10px] font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 underline cursor-pointer disabled:opacity-40 shrink-0"
              >
                {loadingLink ? "Lettura link pubblico…" : "Oppure leggi solo link pubblico (senza accesso Google)"}
              </button>
            </div>

            {link.trim() && (() => {
              const check = extractEditorFormIdFromUrl(link);
              if (check.ok === false && "reason" in check && (check.reason === "responder_link" || check.reason === "short_link")) {
                return (
                  <p className="text-[10px] text-amber-800 dark:text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl px-2.5 py-1.5 leading-relaxed">
                    Questo sembra un link pubblico per gli studenti (<code>/d/e/…</code> o <code>forms.gle</code>): usa{" "}
                    <b className="text-amber-900 dark:text-amber-100">Leggi solo link pubblico</b> qui sopra, oppure apri il modulo in modifica e incolla l&apos;indirizzo{" "}
                    <code className="text-amber-900 dark:text-amber-100">/forms/d/…/edit</code> per importare anche soluzioni e immagini.
                  </p>
                );
              }
              return null;
            })()}
          </div>

          {error && (
            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>

              {/non è pubblico|richiede l'accesso/i.test(error) && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-900 dark:text-amber-100 space-y-1.5">
                  <p className="font-bold">Come rendere il modulo leggibile (una volta sola):</p>
                  <ol className="list-decimal pl-5 space-y-1 text-amber-900 dark:text-amber-100/90 leading-relaxed">
                    <li>In Google Moduli premi <b>Pubblica</b> (o <b>Invia</b>) e, sotto <b>Gestisci</b>, scegli <b>Chiunque abbia il link</b>.</li>
                    <li>Impostazioni → <b>Risposte</b>: “Raccogli indirizzi email” su <b>Non raccogliere</b> o “Rispondente” (non “Verificato”) e disattiva <b>Limita a 1 risposta</b>.</li>
                    <li>Se il tuo account è Workspace, disattiva <b>Limita agli utenti di …</b> (se è grigio, serve l&apos;ok dell&apos;amministratore).</li>
                    <li>Le domande con <b>caricamento file</b> obbligano sempre all&apos;accesso: vanno rimosse per questo modulo.</li>
                  </ol>
                  <p className="text-amber-900/90 dark:text-amber-100/80">
                    Prova il link in una finestra anonima: se si apre senza chiedere l&apos;account, l&apos;import funzionerà.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Read form: review and mark correct answers */}
          {linked && (
            <div className="rounded-2xl bg-blue-500/5 border border-blue-500/25 p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-blue-800 dark:text-blue-200 truncate">{linked.title}</p>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400">
                    {linked.questions.length} domande lette
                    {linked.questions.some((q) => q.image) ? (
                      <span className="ml-1 text-sky-700 dark:text-sky-300">
                        · 🖼 {linked.questions.filter((q) => q.image).length} immagini
                      </span>
                    ) : null}
                    {linked.keySource && linked.keyedCount ? (
                      <span className="ml-1 font-semibold text-blue-700 dark:text-blue-400">
                        · ✅ {linked.keyedCount} corrette lette da {linked.keySource === "api" ? "API Google" : "Apps Script"}
                      </span>
                    ) : null}
                    {choiceQuestions.length > 0 && (
                      keyedChoiceCount > 0 ? (
                        <span
                          className={`ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded font-mono font-bold ${
                            unkeyedChoiceCount === 0
                              ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                              : "bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30"
                          }`}
                        >
                          Chiavi quiz: {keyedChoiceCount}/{choiceQuestions.length}
                        </span>
                      ) : (
                        <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded font-semibold bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-500/30">
                          Questionario fedele (opzioni interattive)
                        </span>
                      )
                    )}
                    {linked.description ? " · descrizione disponibile" : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetAll}
                  disabled={loadingLink || loadingScript || loadingGoogle || connectingGoogle || imageBusy}
                  className="text-[10px] text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-40"
                >
                  <Trash2 className="w-3 h-3" />
                  Svuota
                </button>
              </div>

              {choiceQuestions.length > 0 && keyedChoiceCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-white/5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {unkeyedChoiceCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setOnlyUnkeyedFilter((prev) => !prev)}
                        className={`text-[10px] px-2 py-1 rounded-lg border transition-colors cursor-pointer font-semibold ${
                          activeOnlyUnkeyed
                            ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-400/50"
                            : "bg-white dark:bg-[#131820]/70 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-amber-400/40 hover:text-amber-800 dark:hover:text-amber-200"
                        }`}
                      >
                        {activeOnlyUnkeyed
                          ? `Mostra tutte (${linked.questions.length})`
                          : `Solo senza chiave (${unkeyedChoiceCount})`}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={clearAllAnswers}
                    title="Rimuove tutte le chiavi quiz per importare il modulo come questionario interattivo"
                    className="text-[10px] px-2 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 hover:border-blue-400/40 bg-white dark:bg-[#131820]/70 transition-colors cursor-pointer"
                  >
                    Rimuovi tutte le chiavi (Questionario)
                  </button>
                </div>
              )}

              {linked.importedVia === "script" && !linked.scriptVersion && (
                <p className="text-[10px] text-amber-800 dark:text-amber-200/90 bg-amber-500/5 border border-amber-500/20 rounded-xl p-2 leading-relaxed">
                  Lo script non dichiara la sua versione: il deployment sta eseguendo una copia vecchia del codice.
                  In Apps Script fai <b className="text-amber-900 dark:text-amber-100">Distribuisci → Gestisci distribuzioni → ✏️ →
                  “Nuova versione” → Distribuisci</b>.
                </p>
              )}

              {linked.importedVia === "script" && !linked.questions.some((q) => q.image) && (
                <p className="text-[10px] text-amber-800 dark:text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2 leading-relaxed">
                  Nessuna immagine letta dal modulo. Se le figure sono messe <i>dentro</i> una domanda,
                  Apps Script non le vede: premi <b className="text-amber-900 dark:text-amber-100">Immagine</b> sulla domanda e allega il
                  file (vale anche per i moduli privati).
                </p>
              )}

              {linked.skipped.length > 0 && (
                <ul className="text-[10px] text-amber-800/90 dark:text-amber-200/80 bg-amber-500/5 border border-amber-500/20 rounded-xl p-2 pl-6 list-disc space-y-0.5">
                  {linked.skipped.slice(0, 6).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              )}

              {linked.description && (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {linked.description}
                </div>
              )}

              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {linked.questions.map((q, i) => {
                  const isChoice = (q.kind === "mc" || q.kind === "checkbox") && q.options.length >= 2;
                  const hasChoiceKey =
                    isChoice &&
                    typeof answers[q.id] === "number" &&
                    (answers[q.id] as number) >= 0 &&
                    (answers[q.id] as number) < q.options.length;
                  if (activeOnlyUnkeyed && (!isChoice || hasChoiceKey)) return null;
                  const prevSection = i > 0 ? linked.questions[i - 1].section : undefined;
                  const showSectionHeader = Boolean(q.section && (activeOnlyUnkeyed || q.section !== prevSection));
                  return (
                    <React.Fragment key={q.id}>
                      {showSectionHeader && (
                        <div className="px-2.5 py-2 rounded-xl bg-blue-500/10 border border-blue-500/25 space-y-0.5">
                          <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300">{q.section}</p>
                          {q.sectionDescription && (
                            <p className="text-[10px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                              {q.sectionDescription}
                            </p>
                          )}
                        </div>
                      )}

                      {q.introBlocks && q.introBlocks.length > 0 && (
                        <div className="space-y-1.5">
                          {q.introBlocks.map((blk, bIdx) => (
                            <div
                              key={bIdx}
                              className="px-2.5 py-2 rounded-xl bg-sky-500/8 border border-sky-500/20 space-y-0.5"
                            >
                              {blk.title && (
                                <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-200 whitespace-pre-line">
                                  {blk.title}
                                </p>
                              )}
                              {blk.body && (
                                <p className="text-[10px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                  {blk.body}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        className={`p-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border space-y-1.5 ${
                          isChoice && !hasChoiceKey && keyedChoiceCount > 0 ? "border-amber-500/35" : "border-[#DCE2EC] dark:border-white/10"
                        }`}
                      >
                        <div className="flex items-start gap-1.5">
                          <span className="text-[10px] font-mono text-slate-500 pt-0.5">{i + 1}.</span>
                          <div className="flex-1 min-w-0 space-y-1">
                            <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-snug whitespace-pre-line">
                              {q.question}
                              {q.required && <span className="text-rose-700 dark:text-rose-400 font-bold ml-1">*</span>}
                            </p>
                            {q.description && (
                              <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                                {q.description}
                              </p>
                            )}
                            {q.kind === "grid" && q.grid && q.grid.rows.length > 0 && q.grid.columns.length > 0 && (
                              <div className="overflow-x-auto rounded-lg border border-[#DCE2EC] dark:border-white/10 bg-white dark:bg-[#131820]/70 mt-1">
                                <table className="w-full border-collapse text-left text-[10px]">
                                  <thead>
                                    <tr className="border-b border-[#DCE2EC] dark:border-white/10 bg-slate-50 dark:bg-[#0C0F14]/60">
                                      <th className="py-1.5 px-2 text-slate-600 dark:text-slate-400 font-semibold">
                                        Griglia ({q.grid.rows.length} righe)
                                      </th>
                                      {q.grid.columns.map((col, ci) => (
                                        <th key={ci} className="py-1.5 px-1.5 text-center text-slate-700 dark:text-slate-300 font-semibold whitespace-nowrap">
                                          {col}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {q.grid.rows.slice(0, 5).map((r, ri) => (
                                      <tr key={ri} className="border-b border-slate-200/80 dark:border-white/5 last:border-b-0">
                                        <td className="py-1 px-2 text-slate-700 dark:text-slate-300">{r}</td>
                                        {q.grid!.columns.map((_, ci) => (
                                          <td key={ci} className="py-1 px-1.5 text-center">
                                            <span
                                              className={`inline-block w-3 h-3 ${
                                                q.grid?.type === "CHECKBOX" ? "rounded-sm" : "rounded-full"
                                              } border border-slate-500`}
                                            />
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                    {q.grid.rows.length > 5 && (
                                      <tr>
                                        <td colSpan={q.grid.columns.length + 1} className="py-1 px-2 text-slate-500 italic">
                                          … e altre {q.grid.rows.length - 5} righe (tutte interattive in anteprima e prova)
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            {q.kind === "scale" && q.scale && q.scale.high >= q.scale.low && (
                              <div className="mt-1 px-2 py-1.5 rounded-lg border border-[#DCE2EC] dark:border-white/10 bg-white dark:bg-[#131820]/70 flex flex-wrap items-center gap-2 text-[10px] text-slate-700 dark:text-slate-300">
                                {q.scale.lowLabel && (
                                  <span className="text-slate-600 dark:text-slate-400">{q.scale.lowLabel}</span>
                                )}
                                <div className="flex items-center gap-1">
                                  {Array.from(
                                    { length: Math.min(12, q.scale.high - q.scale.low + 1) },
                                    (_, idx) => q.scale!.low + idx
                                  ).map((val) => (
                                    <span
                                      key={val}
                                      className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70 font-mono text-[10px] text-slate-800 dark:text-slate-200"
                                    >
                                      {val}
                                    </span>
                                  ))}
                                </div>
                                {q.scale.highLabel && (
                                  <span className="text-slate-600 dark:text-slate-400">{q.scale.highLabel}</span>
                                )}
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 text-[9px] uppercase font-bold px-1.5 py-0.5 rounded border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400">
                            {kindBadgeLabel(q)}
                          </span>
                        </div>

                      {(() => {
                        const safeImage = normalizeQuestionImage(q.image);
                        return safeImage ? (
                        <div className="flex items-start gap-2 pl-4">
                          <img
                            src={safeImage}
                            alt="Figura della domanda"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="max-h-24 w-auto max-w-full rounded-lg border border-[#DCE2EC] dark:border-white/10 bg-white p-1 object-contain"
                          />
                          <div className="flex flex-col gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => pickImageFor(q.id)}
                              disabled={imageBusy}
                              className="text-[10px] px-1.5 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-40"
                            >
                              Sostituisci
                            </button>
                            <button
                              type="button"
                              onClick={() => removeImage(q.id)}
                              className="text-[10px] px-1.5 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                            >
                              Rimuovi
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => pickImageFor(q.id)}
                          disabled={imageBusy}
                          title="Allega la figura di questa domanda (pittogramma, schema, immagine)"
                          className="ml-4 inline-flex items-center gap-1 text-[10px] px-1.5 py-1 rounded-lg border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-40"
                        >
                          {uploadingImageId === q.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ImageIcon className="w-3 h-3" />
                          )}
                          Immagine
                        </button>
                      );
                      })()}

                      {isChoice && (
                        <div className="flex flex-wrap gap-1 pl-4">
                          {q.options.map((opt, oi) => {
                            const active = answers[q.id] === oi;
                            return (
                              <button
                                key={oi}
                                type="button"
                                onClick={() => toggleAnswer(q.id, oi)}
                                title={active ? "Rimuovi la risposta corretta" : "Segna come risposta corretta"}
                                className={`text-[10px] px-1.5 py-1 rounded-lg border transition-colors cursor-pointer max-w-full truncate ${
                                  active
                                    ? "bg-blue-500 text-blue-950 border-blue-400 font-bold"
                                    : "bg-white dark:bg-[#131820] text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                                }`}
                              >
                                <span className="font-mono mr-1">{letter(oi)}</span>
                                {opt}
                              </button>
                            );
                          })}
                          {q.hasOther && (
                            <span className="text-[10px] px-1.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-400 italic">
                              + Altro…
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => clearAnswer(q.id)}
                            title="Nessuna chiave quiz: resta una scelta interattiva fedele a Google Moduli"
                            className={`text-[10px] px-1.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                              typeof answers[q.id] !== "number" || (answers[q.id] as number) < 0
                                ? "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-400/45 font-semibold"
                                : "border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-blue-800 dark:hover:text-blue-200 hover:border-blue-500/40"
                            }`}
                          >
                            Senza chiave
                          </button>
                        </div>
                      )}

                      {q.note && <p className="text-[10px] text-amber-800/90 dark:text-amber-200/80 italic pl-4 whitespace-pre-line">{q.note}</p>}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {/* Script Web App: automatic answer key, works for private forms */}
          <details className="rounded-2xl bg-slate-50/90 dark:bg-[#0C0F14]/50 border border-[#DCE2EC] dark:border-white/10 p-3">
            <summary className="cursor-pointer text-[10px] uppercase font-bold tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              Script privato (Web App): corrette automatiche
            </summary>

            <div className="mt-2 space-y-2.5">
              <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Con lo script <code className="mx-0.5">google-forms-export.gs</code> di questo progetto distribuito come App Web,
                l'app legge domande <b className="text-slate-700 dark:text-slate-300">e risposte corrette</b> in una volta sola: anche di moduli privati
                (nessuna condivisione a “Chiunque abbia il link”) e con i punteggi del Quiz Google.
              </p>
              <ol className="list-decimal pl-5 space-y-0.5 text-[10px] text-slate-600 dark:text-slate-400">
                <li>In Google Moduli: ⋮ → <b className="text-slate-700 dark:text-slate-300">Editor di script</b> → incolla <code>google-forms-export.gs</code>.</li>
                <li><b className="text-slate-700 dark:text-slate-300">Distribuisci → Nuova distribuzione → Applicazione Web</b>: “Esegui come me”, “Chiunque”, Distribuisci.</li>
                <li>Copia qui l'<b className="text-slate-700 dark:text-slate-300">URL /exec</b> che ti fornisce e premi <b className="text-slate-700 dark:text-slate-300">Leggi dallo script</b>.</li>
              </ol>
              <p className="text-[10px] text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
                Se hai già distribuito lo script in passato, dopo aver incollato il codice serve
                <b className="text-amber-900 dark:text-amber-100"> Distribuisci → Gestisci distribuzioni → ✏️ → “Nuova versione”</b>:
                salvare il codice non aggiorna l'URL /exec, che continua a eseguire la versione vecchia (senza doGet).
              </p>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  aria-label="URL web app Google Apps Script per esportazione modulo"
                  value={scriptUrl}
                  onChange={(e) => {
                    setScriptUrl(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleScriptRead();
                    }
                  }}
                  placeholder="https://script.google.com/macros/s/…/exec"
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-800 dark:text-slate-200 text-[11px] font-mono outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => void handleScriptRead()}
                  disabled={loadingScript || loadingLink || loadingGoogle || connectingGoogle || !scriptUrl.trim()}
                  className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  {loadingScript ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  {loadingScript ? "Leggo…" : "Leggi dallo script"}
                </button>
              </div>
              <p className="text-[10px] text-slate-500">
                L'URL si riusa per tutti i tuoi moduli: è l'app a passare l'ID del modulo allo script. L'URL deve terminare con <code>/exec</code> o <code>/dev</code>.
                Una volta riusata una lettura, l'URL viene <b>memorizzato nel browser</b> e ti si ripropone già compilato.
              </p>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                <b className="text-slate-700 dark:text-slate-300">Immagini:</b> le figure aggiunte come elemento a sé (icona immagine
                della barra laterale) arrivano da sole, agganciate alla domanda che le segue. Le immagini messe
                <i>dentro</i> una domanda non sono leggibili da Apps Script: dopo la lettura, allega il file con il
                pulsante <b className="text-slate-700 dark:text-slate-300">Immagine</b> accanto alla domanda nel riepilogo.
              </p>
            </div>
          </details>

          {/* Secondary path: CSV produced by the Apps Script */}
          <details className="rounded-2xl bg-slate-50/90 dark:bg-[#0C0F14]/50 border border-[#DCE2EC] dark:border-white/10 p-3">
            <summary className="cursor-pointer text-[10px] uppercase font-bold tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              In alternativa: CSV dello script
            </summary>

            <div className="mt-2 space-y-3">
              <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Usa il CSV solo se il modulo non è pubblico o se lo script ti serve comunque: colonne
                <code className="mx-1">Tipo</code>, <code className="mx-1">Sezione</code>,
                <code className="mx-1">Domanda</code>, <code className="mx-1">Opzione A</code>…<code className="mx-1">H</code>,
                <code className="mx-1">Corretta</code>, <code className="mx-1">Punti</code>, <code className="mx-1">Criteri</code>.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="uppercase font-bold text-slate-500 text-[10px]">Contenuto del file</label>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="cursor-pointer text-[11px] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Carica CSV / TXT
                    <input
                      type="file"
                      accept=".csv,.tsv,.txt,text/plain,text/csv"
                      onChange={handleFile}
                      className="hidden"
                    />
                  </label>
                  {(rawText.trim() || fileName) && (
                    <button
                      type="button"
                      onClick={resetAll}
                      disabled={loadingLink || loadingScript || loadingGoogle || connectingGoogle || imageBusy}
                      className="text-[11px] text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Svuota
                    </button>
                  )}
                </div>
              </div>

              {fileName && <p className="text-[10px] font-mono text-slate-600 dark:text-slate-400">File caricato: {fileName}</p>}

              <textarea
                aria-label="Contenuto CSV o JSON da importare da Google Moduli"
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setLinked(null);
                  setResult(null);
                  setError(null);
                }}
                placeholder={"Il contenuto del CSV comparirà qui dopo il caricamento."}
                className="w-full min-h-[110px] p-3 bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-slate-800 dark:text-slate-200 text-[11px] font-mono outline-none focus:border-blue-500"
              />

              <p className="text-[10px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
                <ClipboardPaste className="w-3 h-3 shrink-0 mt-0.5" />
                Lo script è in sola lettura sul modulo e non richiede permessi all'istituto.
              </p>
            </div>
          </details>

          {result && (
            <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/25 space-y-3">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 text-sm font-bold">
                <CheckCircle2 className="w-4 h-4" />
                Importazione pronta
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5">
                  <p className="text-slate-600 dark:text-slate-400">Tipo</p>
                  <p className="font-bold text-slate-900 dark:text-white">{result.examType}</p>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5">
                  <p className="text-slate-600 dark:text-slate-400">Crocette</p>
                  <p className="font-bold text-slate-900 dark:text-white">{result.multipleChoiceCount}</p>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5">
                  <p className="text-slate-600 dark:text-slate-400">Aperte</p>
                  <p className="font-bold text-slate-900 dark:text-white">{result.openEndedCount}</p>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5">
                  <p className="text-slate-600 dark:text-slate-400">Totale</p>
                  <p className="font-bold text-slate-900 dark:text-white">{result.questionCount}</p>
                </div>
              </div>
              {result.examJson.length > 600000 && (
                <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5 leading-relaxed">
                  Il quiz con le immagini pesa circa {Math.round(result.examJson.length / 1024)} KB: se l'avvio
                  sessione dà errore, togli qualche figura dal riepilogo (le immagini sono già compresse).
                </p>
              )}
              {resultKeyAudit && !resultKeyAudit.valid && (
                <div className="space-y-1 text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/15 border border-amber-500/35 rounded-xl p-2.5">
                  <p className="font-bold">⚠️ Controllo chiavi di correzione prima dell'avvio:</p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {resultKeyAudit.errors.slice(0, 5).map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
              {result.warnings.length > 0 && (
                <ul className="space-y-1 text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5 list-disc pl-6">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200/80 dark:border-white/5 bg-slate-50 dark:bg-[#0C0F14] flex flex-col sm:flex-row justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
          >
            Annulla
          </button>
          {!result ? (
            linked ? (
              <>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={loadingLink || loadingScript || loadingGoogle || connectingGoogle || imageBusy}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Riepilogo
                </button>
                <button
                  type="button"
                  onClick={handleDirectImport}
                  disabled={loadingLink || loadingScript || loadingGoogle || connectingGoogle || imageBusy}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  Importa direttamente nell&apos;editor
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={!hasInput || loadingLink || loadingScript || loadingGoogle || connectingGoogle || imageBusy}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Analizza modulo
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              Importa nell&apos;editor
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
