import { Type } from "@google/genai";
import { collectExamMultipleChoice, collectQuizOpenEnded } from "../src/utils";
import { tolerantJsonParse } from "../src/utils/examStructureRepair";
import { scrubPromptPii } from "../src/utils/privacyPseudonym";

export interface AppsScriptAnswer {
  status: number;
  finalUrl: string;
  contentType: string;
  body: string;
  json: unknown | null;
}

export const MAX_SESSION_PREPARE_JSON_CHARS = 4_000_000;

export function safeDeepCloneForPrepare(
  obj: unknown
): { ok: true; value: any } | { ok: false; reason: "too_large" | "invalid" } {
  try {
    const serialized = JSON.stringify(obj);
    if (!serialized || serialized.length > MAX_SESSION_PREPARE_JSON_CHARS) {
      return { ok: false, reason: "too_large" };
    }
    const parsed = JSON.parse(serialized, (key, value) =>
      key === "__proto__" || key === "constructor" || key === "prototype" ? undefined : value
    );
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export function stripBase64ImagesForPrompt(examJsonOrObj: string | Record<string, any>): string {
  let obj: any = null;
  if (typeof examJsonOrObj === "string") {
    try {
      obj = tolerantJsonParse(examJsonOrObj);
    } catch {
      return examJsonOrObj;
    }
  } else if (examJsonOrObj && typeof examJsonOrObj === "object") {
    obj = examJsonOrObj;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return typeof examJsonOrObj === "string" ? examJsonOrObj : JSON.stringify(examJsonOrObj ?? {});
  }
  const cloned: Record<string, any> = { ...obj };
  if (cloned.images && typeof cloned.images === "object") {
    const imageIds = Object.keys(cloned.images).filter((k) => Boolean(cloned.images[k]));
    delete cloned.images;
    if (imageIds.length > 0) {
      cloned.attachedImageIds = imageIds;
    }
  }
  return JSON.stringify(cloned, null, 2);
}

export function collectExistingExamIds(examObj: any): Set<string> {
  const ids = new Set<string>();
  if (!examObj || typeof examObj !== "object") return ids;
  const collectFromArr = (arr: any) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (item && typeof item === "object" && item.id !== undefined && item.id !== null) {
        const s = String(item.id).trim();
        if (s) ids.add(s);
      }
    }
  };
  collectFromArr(examObj.multipleChoice);
  collectFromArr(examObj.openEnded);
  collectFromArr(examObj.fillInTheBlank);
  collectFromArr(examObj.reflectionQuestions);
  if (Array.isArray(examObj.sections)) {
    for (const sec of examObj.sections) {
      if (!sec || typeof sec !== "object") continue;
      collectFromArr(sec.multipleChoice);
      collectFromArr(sec.openEnded);
      collectFromArr(sec.fillInTheBlank);
      collectFromArr(sec.reflectionQuestions);
    }
  }
  return ids;
}

export function allocateUniqueExamId(usedIds: Set<string>, prefix: string): string {
  let counter = 1;
  let candidate = `${prefix}${counter}`;
  while (usedIds.has(candidate)) {
    counter++;
    candidate = `${prefix}${counter}`;
  }
  usedIds.add(candidate);
  return candidate;
}

export function isForbiddenStaticAssetPath(rawReqPath: string): boolean {
  let pathname = String(rawReqPath || "").split(/[?#]/)[0];
  // Decode up to 2 times to defeat percent-encoding bypasses (e.g. /%73erver.cjs or /server.cjs.%6dap)
  for (let i = 0; i < 2; i++) {
    if (!pathname.includes("%")) break;
    try {
      const decoded = decodeURIComponent(pathname);
      if (decoded === pathname) break;
      pathname = decoded;
    } catch {
      return true;
    }
  }
  const normalized = pathname.replace(/\\/g, "/").replace(/\/{2,}/g, "/").toLowerCase();
  if (/(^|\/)\.\.(\/|$)/.test(normalized)) return true;
  if (/(^|\/)server(\/|$)/.test(normalized)) return true;
  if (/(^|\/)server\.cjs(\.map)?$/.test(normalized)) return true;
  if (/\.(cjs|map|ts|tsx|rules|env|pem|key|sqlite|db)$/.test(normalized)) return true;
  if (/(^|\/)\.env(\.|$)/.test(normalized)) return true;
  if (
    /(^|\/)(package\.json|package-lock\.json|tsconfig\.json|firebase-blueprint\.json|firestore\.rules)$/.test(
      normalized
    )
  ) {
    return true;
  }
  return false;
}

/** Testo visibile di una risposta HTML, corto abbastanza per un messaggio d'errore. */
export function readableHtmlExcerpt(body: string, max = 200): string {
  const text = body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Traduce una risposta inutilizzabile di Apps Script nell'azione da fare.
 * null quando il corpo non è una pagina Google riconoscibile.
 */
export function explainAppsScriptAnswer(answer: AppsScriptAnswer, target: string): string | null {
  const body = answer.body || "";
  const lower = body.toLowerCase();
  const excerpt = readableHtmlExcerpt(body);

  if (/script function not found|function not found|funzione .*non trovata|no se encontró la función/.test(lower)) {
    return "Apps Script risponde “Script function not found: doGet”: la versione ONLINE dello script non contiene doGet. Salvare il codice non aggiorna l'app web: in Apps Script fai Distribuisci → Gestisci distribuzioni → ✏️ → Versione: “Nuova versione” → Distribuisci, poi riprova.";
  }

  if (/accounts\.google\.com|servicelogin|accountchooser|\/consent/.test(answer.finalUrl.toLowerCase())) {
    return "Google ha risposto con la pagina di accesso invece del JSON: la Web App non è raggiungibile in modo anonimo. In Apps Script: Distribuisci → Gestisci distribuzioni → ✏️ → “Chi ha accesso: Chiunque” → Distribuisci. Usa poi l'URL …/exec (non …/dev, che funziona solo per te da loggato).";
  }

  if (/autorizzazione richiesta|authorization required|richiesta di autorizzazione|needs authorization|non autorizzato/.test(lower)) {
    return "Lo script non è ancora autorizzato: apri l'editor di Apps Script, esegui una volta la funzione doGet accettando i permessi, poi ridistribuisci con “Nuova versione”.";
  }

  if (/deployment (?:not found|does not exist)|distribuzione non trovata|deployment non trovato|impossibile trovare/.test(lower)) {
    return "Il link /exec non punta a una distribuzione attiva: ricopia l'URL da Apps Script → Distribuisci → Gestisci distribuzioni → ✏️ → “URL dell'app web”.";
  }

  if (/html/i.test(answer.contentType) || /<html/i.test(body)) {
    return `Apps Script ha restituito una pagina HTML invece del JSON, quasi sempre perché il deployment esegue una versione vecchia dello script. Contenuto: “${excerpt || "pagina senza testo"}”. Apri ${target} nel browser per vedere la risposta esatta, poi fai Distribuisci → Gestisci distribuzioni → ✏️ → “Nuova versione” → Distribuisci.`;
  }

  if (excerpt) {
    const safeContentType = String(answer.contentType || "sconosciuto")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return `Lo script non ha restituito JSON (Content-Type: ${safeContentType || "sconosciuto"}). Contenuto ricevuto: “${excerpt}”.`;
  }

  return null;
}

/** Traduce un rifiuto della Forms API nell'azione da fare. */
export function explainFormsApiFailure(status: number, detail: string): string {
  const safeDetail = String(detail || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  const lower = safeDetail.toLowerCase();
  if (
    /has not been used in project|accessnotconfigured|is disabled|service_disabled|api has not been used/.test(lower)
  ) {
    return "La Google Forms API non è attiva nel progetto Cloud dell'app. Apri console.cloud.google.com → API e servizi → Libreria → Google Forms API → Abilita (sullo stesso progetto del client OAuth) e riprova: non serve rifare l'accesso.";
  }
  if (/insufficient|scope|permission_denied|forbidden/.test(lower) && status === 403) {
    return "L'account scelto non ha concesso la lettura dei moduli: ripeti “Connetti Google” e lascia spuntata la casella dei permessi. Se il modulo è di un altro account, scegli quello che lo possiede.";
  }
  if (status === 404) {
    return "Modulo non trovato con questo account: verifica di aver scelto l'account che possiede il modulo e che il link sia quello giusto.";
  }
  if (status === 401) {
    return "L'autorizzazione Google è scaduta: premi di nuovo “Connetti Google”.";
  }
  if (status >= 500) {
    return "Servizio Google Forms temporaneamente non disponibile. Riprova tra qualche istante.";
  }
  return `Google Forms API ha risposto ${status}${safeDetail ? `: ${safeDetail}` : ""}.`;
}

export function buildExtendExamSystemInstruction(isInputWorkbook: boolean): string {
  return `Sei un docente e progettista didattico esperto della scuola secondaria italiana.
Il tuo compito è generare ESCLUSIVAMENTE I NUOVI CONTENUTI RICHIESTI dal docente da aggiungere all'esame, coerenti con l'argomento e il livello scolastico.

STRUTTURA DELL'ESAME:
- Tipo: ${isInputWorkbook ? "WORKBOOK (sezioni didattiche)" : "QUIZ (domande a risposta multipla e aperte)"}

REGOLE TASSATIVE:
1. Genera SOLO i nuovi quesiti da AGGIUNGERE. NON ripetere o riscrivere le domande già presenti nel JSON caricato.
2. Se il docente chiede domande a scelta multipla: inseriscile in 'newMultipleChoice' con 'question', 4 'options' plausibili e 'correctIndex' (0-3).
3. Se il docente chiede domande aperte o di riflessione in un Quiz: inseriscile in 'newOpenEnded' con 'question' articolata e chiara, e criteri docimologici analitici in 'criteria'.
4. Se il docente chiede domande di riflessione in un Workbook: inseriscile in 'newReflectionQuestions' con 'question' e criteri in 'criteria'.
5. Se il docente chiede una nuova sezione per un Workbook: inseriscila in 'newSections' con 'title', 'sintesi' e 'fillInTheBlank' o 'reflectionQuestions'.
6. In 'addedItems', descrivi sinteticamente ciascun nuovo elemento aggiunto (tipo, titolo, previewText).`;
}

export const EXTEND_EXAM_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    addedItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING },
          title: { type: Type.STRING },
          previewText: { type: Type.STRING },
        },
        required: ["type", "title", "previewText"],
      },
    },
    newMultipleChoice: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          correctIndex: { type: Type.INTEGER },
        },
        required: ["question", "options", "correctIndex"],
      },
    },
    newOpenEnded: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          criteria: { type: Type.STRING },
        },
        required: ["question", "criteria"],
      },
    },
    newReflectionQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          criteria: { type: Type.STRING },
        },
        required: ["question"],
      },
    },
    newSections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          sintesi: { type: Type.STRING },
          fillInTheBlank: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sentence: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ["sentence", "answer"],
            },
          },
          reflectionQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                criteria: { type: Type.STRING },
              },
              required: ["question"],
            },
          },
        },
        required: ["title"],
      },
    },
  },
  required: ["summary", "addedItems"],
};

export function mergeExtendedExamContent(
  baseExam: any,
  data: any,
  isInputWorkbook: boolean
): Array<{ type: string; title: string; previewText: string }> {
  const addedItems: Array<{ type: string; title: string; previewText: string }> = Array.isArray(data.addedItems)
    ? [...data.addedItems]
    : [];
  const usedIds = collectExistingExamIds(baseExam);

  // 1. Merge new Multiple Choice
  if (Array.isArray(data.newMultipleChoice) && data.newMultipleChoice.length > 0) {
    if (isInputWorkbook) {
      if (!Array.isArray(baseExam.sections)) baseExam.sections = [];
      let lastSec = baseExam.sections[baseExam.sections.length - 1];
      if (!lastSec) {
        lastSec = { title: "Sezione Didattica", multipleChoice: [], fillInTheBlank: [], reflectionQuestions: [] };
        baseExam.sections.push(lastSec);
      }
      if (!Array.isArray(lastSec.multipleChoice)) lastSec.multipleChoice = [];
      for (let i = 0; i < data.newMultipleChoice.length; i++) {
        const mc = data.newMultipleChoice[i];
        const newId = allocateUniqueExamId(usedIds, "q_mc_");
        lastSec.multipleChoice.push({
          id: newId,
          question: mc.question,
          options: mc.options,
          correctIndex: mc.correctIndex,
        });
        if (!addedItems.some((a) => a.previewText === mc.question)) {
          addedItems.push({
            type: "multiple_choice",
            title: `Crocetta (${lastSec.title || "Sezione"})`,
            previewText: mc.question,
          });
        }
      }
    } else {
      if (!Array.isArray(baseExam.multipleChoice)) baseExam.multipleChoice = [];
      const baseIndex = baseExam.multipleChoice.length;
      for (let i = 0; i < data.newMultipleChoice.length; i++) {
        const mc = data.newMultipleChoice[i];
        const newId = allocateUniqueExamId(usedIds, "q_mc_");
        baseExam.multipleChoice.push({
          id: newId,
          question: mc.question,
          options: mc.options,
          correctIndex: mc.correctIndex,
        });
        if (!addedItems.some((a) => a.previewText === mc.question)) {
          addedItems.push({
            type: "multiple_choice",
            title: `Domanda a Crocette #${baseIndex + i + 1}`,
            previewText: mc.question,
          });
        }
      }
    }
  }

  // 2. Merge new Open Ended questions
  if (Array.isArray(data.newOpenEnded) && data.newOpenEnded.length > 0) {
    if (isInputWorkbook) {
      if (!Array.isArray(baseExam.sections)) baseExam.sections = [];
      let lastSec = baseExam.sections[baseExam.sections.length - 1];
      if (!lastSec) {
        lastSec = { title: "Sezione Didattica", reflectionQuestions: [] };
        baseExam.sections.push(lastSec);
      }
      if (!Array.isArray(lastSec.reflectionQuestions)) lastSec.reflectionQuestions = [];
      for (let i = 0; i < data.newOpenEnded.length; i++) {
        const oe = data.newOpenEnded[i];
        const newId = allocateUniqueExamId(usedIds, "ref_");
        lastSec.reflectionQuestions.push({
          id: newId,
          question: oe.question,
          criteria: oe.criteria || "Valutare pertinenza, correttezza concettuale e proprietà lessicale.",
          weight: 1,
        });
        if (!addedItems.some((a) => a.previewText === oe.question)) {
          addedItems.push({
            type: "reflection",
            title: `Riflessione (${lastSec.title || "Sezione"})`,
            previewText: oe.question,
          });
        }
      }
    } else {
      if (!Array.isArray(baseExam.openEnded)) baseExam.openEnded = [];
      const baseIndex = baseExam.openEnded.length;
      for (let i = 0; i < data.newOpenEnded.length; i++) {
        const oe = data.newOpenEnded[i];
        const newId = allocateUniqueExamId(usedIds, "q_open_");
        baseExam.openEnded.push({
          id: newId,
          question: oe.question,
          criteria: oe.criteria || "Valutare chiarezza espositiva, pertinenza e coerenza argomentativa.",
          weight: 1,
        });
        if (!addedItems.some((a) => a.previewText === oe.question)) {
          addedItems.push({
            type: "open_ended",
            title: `Domanda Aperta #${baseIndex + i + 1}`,
            previewText: oe.question,
          });
        }
      }
    }
  }

  // 3. Merge new Reflection Questions
  if (Array.isArray(data.newReflectionQuestions) && data.newReflectionQuestions.length > 0) {
    if (isInputWorkbook) {
      if (!Array.isArray(baseExam.sections)) baseExam.sections = [];
      let lastSec = baseExam.sections[baseExam.sections.length - 1];
      if (!lastSec) {
        lastSec = { title: "Sezione Didattica", reflectionQuestions: [] };
        baseExam.sections.push(lastSec);
      }
      if (!Array.isArray(lastSec.reflectionQuestions)) lastSec.reflectionQuestions = [];
      for (let i = 0; i < data.newReflectionQuestions.length; i++) {
        const rq = data.newReflectionQuestions[i];
        const newId = allocateUniqueExamId(usedIds, "ref_");
        lastSec.reflectionQuestions.push({
          id: newId,
          question: rq.question,
          criteria: rq.criteria || "Valutare capacità critica, originalità e coerenza.",
          weight: 1,
        });
        if (!addedItems.some((a) => a.previewText === rq.question)) {
          addedItems.push({
            type: "reflection",
            title: `Riflessione (${lastSec.title || "Sezione"})`,
            previewText: rq.question,
          });
        }
      }
    } else {
      if (!Array.isArray(baseExam.openEnded)) baseExam.openEnded = [];
      const baseIndex = baseExam.openEnded.length;
      for (let i = 0; i < data.newReflectionQuestions.length; i++) {
        const rq = data.newReflectionQuestions[i];
        const newId = allocateUniqueExamId(usedIds, "q_ref_");
        baseExam.openEnded.push({
          id: newId,
          question: rq.question,
          criteria: rq.criteria || "Valutare profondità di riflessione e giudizio autonomo.",
          weight: 1,
        });
        if (!addedItems.some((a) => a.previewText === rq.question)) {
          addedItems.push({
            type: "open_ended",
            title: `Riflessione Critica #${baseIndex + i + 1}`,
            previewText: rq.question,
          });
        }
      }
    }
  }

  // 4. Merge new Sections (Workbook)
  if (Array.isArray(data.newSections) && data.newSections.length > 0) {
    if (!Array.isArray(baseExam.sections)) baseExam.sections = [];
    for (const ns of data.newSections) {
      const secNum = baseExam.sections.length + 1;
      baseExam.sections.push({
        title: ns.title,
        sintesi: ns.sintesi || "",
        fillInTheBlank: (ns.fillInTheBlank || []).map((fib: any) => ({
          id: allocateUniqueExamId(usedIds, `fib_${secNum}_`),
          sentence: fib.sentence,
          answer: fib.answer,
        })),
        reflectionQuestions: (ns.reflectionQuestions || []).map((rq: any) => ({
          id: allocateUniqueExamId(usedIds, `ref_${secNum}_`),
          question: rq.question,
          criteria: rq.criteria || "Valutare comprensione e riflessione critica.",
        })),
      });
    }
  }

  return addedItems;
}

export function buildGenerateExamPromptSystem(params: {
  isWorkbook: boolean;
  schoolLevel: string;
  diffLevel: string;
  qCount: number;
  includeOpenEnded: boolean;
  strictSourceOnly: boolean;
}): string {
  const { isWorkbook, schoolLevel, diffLevel, qCount, includeOpenEnded, strictSourceOnly } = params;
  const strictRule = strictSourceOnly
    ? "\n\nVINCOLO DI ANCORAGGIO RIGOROSO ALLE FONTI DEL DOCENTE: Formula TUTTE le domande, le risposte corrette, i distrattori e le sintesi basandoti ESCLUSIVAMENTE sui concetti e sui dati effettivamente presenti nel testo/documento fornito dal docente. NON introdurre fatti o nozioni esterne non trattate nella fonte."
    : "";

  if (isWorkbook) {
    return `Sei un docente esperto e autore di testi scolastici per la scuola italiana (${schoolLevel}).
Il tuo compito è creare un **Workbook didattico interattivo** sull'argomento o sul documento fornito dal docente.
Difficoltà richiesta: ${diffLevel}.
Numero di sezioni: 2 o 3 sezioni tematiche ben articolate.${strictRule}

STRUTTURA RIGOROSA DEL JSON DI OUTPUT:
{
  "title": "[Titolo chiaro e accattivante della verifica]",
  "sections": [
    {
      "title": "[Titolo sezione 1]",
      "sintesi": "[Testo didattico chiaro, rigoroso ed essenziale di 1-2 paragrafi sui concetti chiave]",
      "fillInTheBlank": [
        {
          "id": "fib_1",
          "sentence": "Frase didattica con una singola parola o concetto chiave omesso sostituito TASSATIVAMENTE da '________' (es. 'L\\'organo principale della respirazione cellulare è il ________.')",
          "answer": "mitocondrio"
        }
      ],
      "reflectionQuestions": [
        {
          "id": "rq_1",
          "question": "Quesito aperto di riflessione critica, argomentazione o applicazione pratica personale (es. 'Spiega per quale motivo...')",
          "criteria": "2-3 criteri essenziali di valutazione (es. 'Pertinenza alla consegna; profondità argomentativa; collegamenti personali')"
        }
      ]
    }
  ],
  "recommendedDurationMinutes": 45,
  "summaryDescription": "Breve descrizione degli obiettivi educativi e competenze testate."
}

[REGOLA CRITICA PER 'fillInTheBlank' (COMPLETAMENTO TESTI)]:
1. Nella proprietà 'sentence' la parola o il termine mancante DEVE ESSERE TASSATIVAMENTE SOSTITUITO DAI TRATTINI BASSI '________'.
2. È SEVERAMENTE VIETATO inserire la parola corretta all'interno della frase (né in chiaro, né tra parentesi quadre come '[parola]'). La soluzione deve essere omessa e sostituita SOLO da '________'.
3. Nella proprietà 'answer' inserisci il termine corretto e, se applicabile, 1 o 2 sinonimi o varianti lessicali valide separati dalla barra verticale '|' (es. "answer": "autodeterminazione | libertà di scelta | autonomia", oppure "answer": "fotosintesi | fotosintesi clorofilliana"). In questo modo il sistema premierà anche chi usa un sinonimo didatticamente valido.

Ogni sezione DEVE contenere da 2 a 4 frasi fillInTheBlank e 1 domanda di riflessione (reflectionQuestions).
Per le 1-2 frasi più importanti di tutto il workbook aggiungi il campo "weight": 2 (domanda fondamentale, vale doppio); tutte le altre omettono il campo (peso 1 implicito).
Genera solo JSON valido conforme allo schema.`;
  }

  return `Sei un docente esperto e autore di verifiche scolastiche per la scuola italiana (${schoolLevel}).
Il tuo compito è creare un **Quiz didattico a scelta multipla** sull'argomento o sul documento fornito dal docente.
Difficoltà richiesta: ${diffLevel}.
Numero di domande a risposta multipla da generare: ${qCount}.
${includeOpenEnded ? "Includi anche 1 o 2 domande a risposta aperta (openEnded) per valutare l'argomentazione critica personale." : "Non includere domande aperte (array openEnded vuoto: [])."}` +
    `${strictRule}

STRUTTURA RIGOROSA DEL JSON DI OUTPUT:
{
  "title": "[Titolo chiaro e accattivante del Quiz]",
  "multipleChoice": [
    {
      "id": "mc_1",
      "question": "[Testo del quesito chiaro e inequivocabile]",
      "options": ["Opzione A (esatta o distrattore)", "Opzione B", "Opzione C", "Opzione D"],
      "correctIndex": 0,
      "explanation": "Breve spiegazione didattica del perché questa opzione è corretta."
    }
  ],
  "openEnded": ${
    includeOpenEnded
      ? `[
    {
      "id": "oe_1",
      "question": "[Domanda di argomentazione critica aperta coerente con il livello scolastico]",
      "criteria": "2-3 criteri essenziali di valutazione (es. 'Correttezza dei contenuti; uso del lessico specifico; coerenza argomentativa')"
    }
  ]`
      : `[]`
  },
  "recommendedDurationMinutes": ${Math.round(qCount * 3 + (includeOpenEnded ? 15 : 0))},
  "summaryDescription": "Breve sintesi degli obiettivi didattici della prova."
}

REGOLE ESSENZIALI:
1. Le 4 opzioni di ciascuna domanda a scelta multipla devono essere plausibili e grammaticalmente omogenee (nessun distrattore banale).
2. L'indice 'correctIndex' deve corrispondere rigorosamente all'opzione esatta. Distribuisci le risposte corrette tra gli indici 0, 1, 2, 3 senza concentrarle tutte su una sola lettera.
3. Per le 1-2 domande a scelta multipla più importanti (nodi concettuali fondamentali) aggiungi il campo "weight": 2 (vale doppio nel voto); tutte le altre omettono il campo (peso 1 implicito).
4. Genera solo JSON valido conforme.`;
}

export function buildGenerateExamRequestPayload(params: {
  topic: string;
  youtubeParsed: { canonicalUrl: string } | null;
  youtubeTitleRaw: string;
  sourceFileName: string;
  pdfBase64Raw: string;
  strictSourceOnly: boolean;
}): { effectiveTopicText: string; requestContents: any } {
  const { topic, youtubeParsed, youtubeTitleRaw, sourceFileName, pdfBase64Raw, strictSourceOnly } = params;
  const effectiveTopicText =
    topic.trim() ||
    (youtubeParsed
      ? youtubeTitleRaw
        ? `Video YouTube selezionato dal docente: ${youtubeTitleRaw}`
        : "Video didattico YouTube allegato dal docente"
      : sourceFileName
        ? `Documento allegato dal docente: ${sourceFileName}`
        : "Documento didattico PDF allegato dal docente");

  const safeTopic = scrubPromptPii(effectiveTopicText).scrubbedText;
  const textInstruction = youtubeParsed
    ? `Analizza attentamente l'intero video YouTube allegato (audio parlato, spiegazioni, slide/testi mostrati a schermo e concetti chiave dall'inizio alla fine) per creare la verifica didattica in italiano.${youtubeTitleRaw ? `\nTitolo del video: ${scrubPromptPii(youtubeTitleRaw).scrubbedText}` : ""}${topic.trim() ? `\n\nIndicazioni o trascrizione aggiuntiva del docente:\n${safeTopic}` : ""}\n\nNOTA BENE: Distribuisci le domande in modo equilibrato su TUTTA la durata del video (parte iniziale, centrale e conclusiva), senza concentrarle solo sui primi minuti.${strictSourceOnly ? "\n\nRICHIESTA ESPLICITA: attieniti esclusivamente ai contenuti effettivamente esposti nel video (e nelle eventuali indicazioni del docente)." : ""}`
    : `Argomento o indicazioni del docente per la verifica:\n${safeTopic}${safeTopic.trim().length > 15000 ? "\n\nNOTA BENE: il testo sopra è una trascrizione o dispensa lunga e completa. Distribuisci le domande in modo proporzionato su TUTTO l'arco del testo (inizio, parte centrale e finale), senza concentrarle solo sulla prima parte." : ""}${strictSourceOnly ? "\n\nRICHIESTA ESPLICITA: attieniti esclusivamente al documento/testo fornito." : ""}`;

  let requestContents: any = textInstruction;
  if (youtubeParsed) {
    const parts: any[] = [
      {
        fileData: {
          fileUri: youtubeParsed.canonicalUrl,
          mimeType: "video/mp4",
        },
      },
    ];
    if (pdfBase64Raw) {
      parts.push({
        inlineData: {
          mimeType: "application/pdf",
          data: pdfBase64Raw.replace(/^data:application\/pdf;base64,/, ""),
        },
      });
    }
    parts.push({ text: textInstruction });
    requestContents = { parts };
  } else if (pdfBase64Raw) {
    requestContents = {
      parts: [
        {
          inlineData: {
            mimeType: "application/pdf",
            data: pdfBase64Raw.replace(/^data:application\/pdf;base64,/, ""),
          },
        },
        { text: textInstruction },
      ],
    };
  }

  return { effectiveTopicText, requestContents };
}

export function assembleGeneratedExamObj(params: {
  generatedData: any;
  isWorkbook: boolean;
  youtubeTitleRaw: string;
  sourceFileName: string;
  effectiveTopicText: string;
}) {
  const { generatedData, isWorkbook, youtubeTitleRaw, sourceFileName, effectiveTopicText } = params;
  const hasGeneratedSections = Array.isArray(generatedData.sections) && generatedData.sections.length > 0;
  return {
    title:
      generatedData.title ||
      youtubeTitleRaw ||
      (sourceFileName ? sourceFileName.replace(/\.pdf$/i, "") : effectiveTopicText.substring(0, 40)),
    ...(isWorkbook
      ? {
          sections: generatedData.sections || [],
          ...(Array.isArray(generatedData.multipleChoice) && generatedData.multipleChoice.length > 0
            ? { multipleChoice: generatedData.multipleChoice }
            : {}),
          ...(Array.isArray(generatedData.fillInTheBlank) && generatedData.fillInTheBlank.length > 0
            ? { fillInTheBlank: generatedData.fillInTheBlank }
            : {}),
          ...(Array.isArray(generatedData.reflectionQuestions) && generatedData.reflectionQuestions.length > 0
            ? { reflectionQuestions: generatedData.reflectionQuestions }
            : {}),
        }
      : hasGeneratedSections && (!Array.isArray(generatedData.multipleChoice) || generatedData.multipleChoice.length === 0)
        ? {
            sections: generatedData.sections,
            ...(Array.isArray(generatedData.openEnded) && generatedData.openEnded.length > 0
              ? { openEnded: generatedData.openEnded }
              : {}),
          }
        : {
            multipleChoice: collectExamMultipleChoice(generatedData),
            openEnded: collectQuizOpenEnded(generatedData),
          }),
  };
}
