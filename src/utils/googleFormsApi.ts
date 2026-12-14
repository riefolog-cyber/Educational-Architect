/**
 * Conversione del payload della Google Forms API (`forms.get`) nello stesso
 * `LinkedFormPayload` usato dall'import via link pubblico e via Apps Script.
 *
 * L'API ufficiale è l'unica fonte che vede:
 *  - le immagini messe DENTRO una domanda (`questionItem.image`), che `FormApp`
 *    non espone e che la pagina pubblica non contiene in modo affidabile;
 *  - la chiave del Quiz (`grading.correctAnswers`, `option.isCorrect`) e i punti.
 *
 * Le immagini non vengono scaricate qui: il chiamante passa `imageFor`, che
 * riceve il `contentUri` e restituisce il data URL già scaricato (server con
 * token OAuth), oppure undefined se non è stato possibile.
 */

import {
  cleanFormMultilineText,
  cleanFormText,
  normalizeQuestionImage,
  type ExamChoiceType,
  type ExamInputType,
  type LinkedFormIntroBlock,
  type LinkedFormPayload,
  type LinkedFormQuestion,
  type LinkedQuestionKind,
} from "./googleFormsLink";

/** Risolve un `contentUri` della Forms API nel data URL dell'immagine. */
export type FormsImageResolver = (contentUri: string) => string | undefined;

export interface FormsApiBuildOptions {
  /** Link del modulo usato dal docente (finisce in `sourceUrl`). */
  sourceUrl?: string;
  /** Immagini già scaricate, per `contentUri`. */
  imageFor?: FormsImageResolver;
}

function choiceOptions(question: any): {
  options: { text: string; correct: boolean }[];
  hasOther: boolean;
} {
  const raw = Array.isArray(question?.choiceQuestion?.options) ? question.choiceQuestion.options : [];
  let hasOther = false;
  const options: { text: string; correct: boolean }[] = [];
  for (const opt of raw) {
    if (opt?.isOther === true) {
      hasOther = true;
      continue;
    }
    const text = cleanFormText(opt?.value);
    if (text.length > 0) {
      options.push({ text, correct: opt?.isCorrect === true });
    }
  }
  return { options, hasOther };
}

function gradingOf(question: any): { points?: number; expected?: string; answers: string[]; explanation?: string } {
  const grading = question?.grading;
  if (!grading || typeof grading !== "object") return { answers: [] };
  const rawAnswers = Array.isArray(grading.correctAnswers?.answers) ? grading.correctAnswers.answers : [];
  const answers = rawAnswers
    .map((answer: any) => cleanFormText(answer?.value))
    .filter((value: string) => value.length > 0);
  const expected = answers[0];
  const points = typeof grading.pointValue === "number" && grading.pointValue > 0 ? grading.pointValue : undefined;
  const explanation =
    cleanFormMultilineText(grading.whenRight?.text) ||
    cleanFormMultilineText(grading.generalFeedback?.text) ||
    undefined;
  return {
    ...(points !== undefined ? { points } : {}),
    ...(expected ? { expected } : {}),
    ...(explanation ? { explanation } : {}),
    answers,
  };
}

function imageOf(image: any, resolve?: FormsImageResolver): string | undefined {
  const uri = typeof image?.contentUri === "string" ? image.contentUri.trim() : "";
  if (!uri || !resolve) return undefined;
  const src = normalizeQuestionImage(resolve(uri));
  return src && src.startsWith("data:image/") ? src : undefined;
}

function shortName(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 60 ? `${compact.slice(0, 60)}...` : compact;
}

/**
 * Trasforma il form restituito da `forms.googleapis.com/v1/forms/{id}` in
 * domande dell'app preservando formattazione multiriga, descrizioni, blocchi di
 * testo (`textItem`), sezioni (`pageBreakItem`), griglie, scale, scelte, data/ora e ordine esatto.
 */
export function buildLinkedFormFromApi(
  apiForm: unknown,
  options: FormsApiBuildOptions = {}
): LinkedFormPayload | null {
  const raw = apiForm as any;
  const items = Array.isArray(raw?.items) ? raw.items : [];
  const resolveImage = options.imageFor;

  const questions: LinkedFormQuestion[] = [];
  const skipped: string[] = [];
  const usedIds = new Set<string>();
  let section: string | undefined;
  let sectionId: string | undefined;
  let sectionDescription: string | undefined;
  let sectionSeq = 0;
  /** Immagine-elemento in attesa della domanda che la segue (come nel modulo). */
  let pendingImage: string | undefined;
  /** Blocchi di testo/istruzioni (`textItem` / didascalie `imageItem`) in attesa della domanda successiva. */
  let pendingBlocks: LinkedFormIntroBlock[] = [];
  let keyed = 0;

  items.forEach((item: any, index: number) => {
    if (!item || typeof item !== "object") return;

    if (item.pageBreakItem) {
      const secTitle = cleanFormText(item.title) || cleanFormText(item.pageBreakItem?.title);
      const secDesc = cleanFormMultilineText(item.description);
      sectionSeq += 1;
      sectionId = String(item.itemId || `pb_${sectionSeq}_${index}`);
      section = secTitle || `Sezione ${sectionSeq + 1}`;
      sectionDescription = secDesc || undefined;
      return;
    }

    if (item.imageItem) {
      const src = imageOf(item.imageItem.image, resolveImage);
      if (src) pendingImage = src;
      const imgTitle = cleanFormMultilineText(item.title);
      const imgDesc = cleanFormMultilineText(item.description);
      if (imgTitle || imgDesc) {
        pendingBlocks.push({
          ...(imgTitle ? { title: imgTitle } : {}),
          ...(imgDesc ? { body: imgDesc } : {}),
        });
      }
      return;
    }

    if (item.videoItem) {
      skipped.push(`Elemento ${index + 1} (video): non importabile.`);
      return;
    }

    // Griglia: le righe sono domande, le colonne sono le opzioni.
    if (item.questionGroupItem) {
      const group = item.questionGroupItem;
      const title = cleanFormMultilineText(item.title);
      const itemDesc = cleanFormMultilineText(item.description);
      const rows = (Array.isArray(group?.questions) ? group.questions : [])
        .map((row: any) => cleanFormText(row?.rowQuestion?.title))
        .filter((row: string) => row.length > 0);
      const columns = (Array.isArray(group?.grid?.columns?.options) ? group.grid.columns.options : [])
        .map((col: any) => cleanFormText(col?.value))
        .filter((col: string) => col.length > 0);
      const gridTypeRaw = String(group?.grid?.columns?.type || "").toUpperCase();
      const gridType: "RADIO" | "CHECKBOX" = gridTypeRaw === "CHECKBOX" ? "CHECKBOX" : "RADIO";
      const required = (Array.isArray(group?.questions) ? group.questions : []).some(
        (row: any) => row?.required === true
      );

      if (!title) {
        skipped.push(`Elemento ${index + 1} (griglia senza titolo) saltato.`);
        return;
      }

      let id = String(item.itemId || `item_${index}`);
      if (usedIds.has(id)) id = `${id}_${index}`;
      usedIds.add(id);

      const groupOwnImage = imageOf(group?.image, resolveImage);
      const gridImage = groupOwnImage || pendingImage;
      if (!groupOwnImage && pendingImage) pendingImage = undefined;
      const attachedBlocks = pendingBlocks.length > 0 ? pendingBlocks : undefined;
      pendingBlocks = [];

      questions.push({
        id,
        kind: "grid",
        question: title,
        ...(itemDesc ? { description: itemDesc } : {}),
        options: columns,
        required,
        order: questions.length + 1,
        ...(section ? { section } : {}),
        ...(section && sectionId ? { sectionId } : {}),
        ...(section && sectionDescription ? { sectionDescription } : {}),
        ...(attachedBlocks ? { introBlocks: attachedBlocks } : {}),
        ...(gridImage ? { image: gridImage } : {}),
        ...(rows.length > 0 || columns.length > 0 ? { grid: { rows, columns, type: gridType } } : {}),
      });
      return;
    }

    const question = item.questionItem?.question;
    if (!question) {
      // textItem (Titolo e descrizione / brano di lettura / consegna tra le domande):
      // preserviamolo e agganciamolo subito sopra alla domanda successiva.
      const blockTitle = cleanFormMultilineText(item.title);
      const blockBody = cleanFormMultilineText(item.description);
      if (blockTitle || blockBody) {
        pendingBlocks.push({
          ...(blockTitle ? { title: blockTitle } : {}),
          ...(blockBody ? { body: blockBody } : {}),
        });
      }
      return;
    }

    const title = cleanFormMultilineText(item.title);
    const itemDesc = cleanFormMultilineText(item.description);
    if (!title) {
      skipped.push(`Elemento ${index + 1} senza testo, saltato.`);
      return;
    }

    if (question.fileUploadQuestion) {
      skipped.push(`“${shortName(title)}”: caricamento file, non importabile.`);
      return;
    }

    let id = String(item.itemId || `item_${index}`);
    if (usedIds.has(id)) id = `${id}_${index}`;
    usedIds.add(id);

    const grading = gradingOf(question);
    let kind: LinkedQuestionKind = "open";
    let note: string | undefined;
    let options: string[] = [];
    let choiceType: ExamChoiceType | undefined;
    let hasOther: boolean | undefined;
    let correctIndex: number | undefined;
    let shortAnswer: boolean | undefined;
    let inputType: ExamInputType | undefined;
    let scaleMeta: LinkedFormQuestion["scale"];

    if (question.choiceQuestion) {
      const parsedChoices = choiceOptions(question);
      const list = parsedChoices.options;
      options = list.map((opt) => opt.text);
      const rawType = String(question.choiceQuestion?.type || "").toUpperCase();
      choiceType =
        rawType === "CHECKBOX"
          ? "CHECKBOX"
          : rawType === "DROP_DOWN"
          ? "DROP_DOWN"
          : "RADIO";
      const isCheckbox = choiceType === "CHECKBOX";
      if (parsedChoices.hasOther && choiceType !== "DROP_DOWN") {
        hasOther = true;
      }

      if (options.length < 2 && !(options.length === 1 && hasOther)) {
        kind = "open";
        choiceType = undefined;
        hasOther = undefined;
        skipped.push(`“${shortName(title)}”: opzioni non leggibili, importata come domanda aperta.`);
      } else {
        kind = isCheckbox ? "checkbox" : "mc";
        let firstCorrect = list.findIndex((opt) => opt.correct);
        let allCorrect = list.filter((opt) => opt.correct).map((opt) => opt.text);

        // Google Forms API v1 stores quiz keys inside grading.correctAnswers.answers[].value
        if (firstCorrect < 0 && grading.answers.length > 0) {
          const normalizedAnswers = new Set(grading.answers.map((a) => a.toLowerCase()));
          const matchedIndices: number[] = [];
          options.forEach((optText, optIdx) => {
            if (normalizedAnswers.has(optText.toLowerCase())) {
              matchedIndices.push(optIdx);
            }
          });
          if (matchedIndices.length > 0) {
            firstCorrect = matchedIndices[0];
            allCorrect = matchedIndices.map((optIdx) => options[optIdx]);
          }
        }

        if (firstCorrect >= 0) {
          correctIndex = firstCorrect;
          if (allCorrect.length > 1) note = `Risposte accettate dal modulo: ${allCorrect.join(" · ")}`;
        }
        if (isCheckbox && correctIndex !== undefined && !note) {
          note = `Caselle multiple, uso come corretta solo “${options[correctIndex]}”.`;
        }
      }
    } else if (question.scaleQuestion) {
      kind = "scale";
      const scale = question.scaleQuestion;
      const from = Number(scale?.low);
      const to = Number(scale?.high);
      const lowLabel = cleanFormText(scale?.lowLabel);
      const highLabel = cleanFormText(scale?.highLabel);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        scaleMeta = {
          low: from,
          high: to,
          ...(lowLabel ? { lowLabel } : {}),
          ...(highLabel ? { highLabel } : {}),
        };
      }
    } else if (question.textQuestion) {
      kind = "open";
      if (!question.textQuestion?.paragraph) {
        shortAnswer = true;
      }
    } else if (question.dateQuestion) {
      kind = "open";
      inputType = question.dateQuestion?.includeTime ? "datetime" : "date";
    } else if (question.timeQuestion) {
      kind = "open";
      inputType = "time";
    } else if (question.ratingQuestion) {
      kind = "scale";
      const maxLevel = Number(question.ratingQuestion?.ratingScaleLevel) || 5;
      scaleMeta = { low: 1, high: maxLevel };
    } else if (question.rowQuestion) {
      kind = "open";
      note = `Domanda di griglia, riga “${cleanFormText(question.rowQuestion?.title) || title}”.`;
    }

    if (grading.expected && !(question.choiceQuestion && correctIndex !== undefined)) {
      note = note
        ? `${note} Risposta attesa dal modulo: ${grading.expected}.`
        : `Risposta breve attesa dal modulo: ${grading.expected}`;
    }

    // L'immagine-elemento si aggancia alla prima domanda che non ne ha già una:
    // una figura in più non va persa, e il docente può spostarla dal riepilogo.
    const own = imageOf(item.questionItem?.image, resolveImage);
    let image = own;
    if (!own && pendingImage) {
      image = pendingImage;
      pendingImage = undefined;
    }

    const attachedBlocks = pendingBlocks.length > 0 ? pendingBlocks : undefined;
    pendingBlocks = [];

    if (correctIndex !== undefined) keyed++;

    questions.push({
      id,
      kind,
      question: title,
      ...(itemDesc ? { description: itemDesc } : {}),
      options: kind === "mc" || kind === "checkbox" ? options : [],
      ...(choiceType ? { choiceType } : {}),
      ...(hasOther ? { hasOther: true } : {}),
      required: question?.required === true,
      order: questions.length + 1,
      ...(section ? { section } : {}),
      ...(section && sectionId ? { sectionId } : {}),
      ...(section && sectionDescription ? { sectionDescription } : {}),
      ...(attachedBlocks ? { introBlocks: attachedBlocks } : {}),
      ...(shortAnswer ? { shortAnswer: true } : {}),
      ...(inputType ? { inputType } : {}),
      ...(scaleMeta ? { scale: scaleMeta } : {}),
      ...(grading.explanation ? { explanation: grading.explanation } : {}),
      ...(correctIndex !== undefined ? { correctIndex } : {}),
      ...(grading.points && grading.points !== 1 ? { points: grading.points } : {}),
      ...(image ? { image } : {}),
      ...(note ? { note } : {}),
    });
  });

  if (questions.length === 0) return null;

  const title = cleanFormText(raw?.info?.title) || "Modulo Google";
  const baseDescription = cleanFormMultilineText(raw?.info?.description);
  const trailingText =
    pendingBlocks.length > 0
      ? pendingBlocks
          .map((b) => [b.title, b.body].filter(Boolean).join("\n"))
          .filter(Boolean)
          .join("\n\n")
      : "";
  const description = [baseDescription, trailingText].filter(Boolean).join("\n\n") || undefined;

  return {
    title,
    ...(description ? { description } : {}),
    questions,
    skipped,
    ...(keyed > 0 ? { keySource: "api" as const, keyedCount: keyed } : {}),
    importedVia: "google",
    sourceUrl: cleanFormText(options.sourceUrl),
  };
}

