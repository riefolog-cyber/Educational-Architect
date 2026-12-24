/**
 * Pedagogical PDF and ZIP archive exporter for student submissions.
 */

import { SavedSubmission } from "../types";
import {
  downloadBlobFile,
  isFibAnswerCorrect,
  getFibSentenceParts,
  extractBreakdownFromSubmission,
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookReflections,
  evaluateMcSelection,
  extractFibExpected,
  formatItalianDateTime,
  formatItalianScholasticGrade,
  formatSelfAssessmentDisplay,
  isSubmissionPendingGrade,
  isValidNumericScore,
  isWorkbookExamData,
  safeParseJson,
} from "../utils";
import { buildExamLedgerSummary, type ExamLedgerSessionRef } from "./examAnalytics";
import { getSubmissionBlindCode } from "./privacyPseudonym";
import { resolveSubmissionClass, UNSPECIFIED_CLASS_LABEL } from "./classGrouping";
import { normalizeQuestionImage } from "./googleFormsLink";
import { extractZeroPiiCodeFromEntity, isZeroPiiSubmission } from "./zeroPiiRoster";

function resolveSafePdfRasterImage(src: unknown): string {
  const safe = normalizeQuestionImage(src);
  return safe && /^data:image\//i.test(safe) ? safe : "";
}

function pdfOptionLabel(index: number): string {
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

function sanitizeFilenameSlug(raw: unknown, fallback: string): string {
  return (
    String(raw || "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "") || fallback
  );
}

/**
 * Triggers a reliable PDF file download using a DOM-attached anchor and Blob URL.
 * jsPDF's built-in `doc.save()` uses a detached `<a>` clicked inside `setTimeout(..., 0)`
 * via `dispatchEvent(new MouseEvent('click'))`, which is silently dropped in sandboxed
 * iframes, Safari, and strict browsers after an async `import('jspdf')`.
 */
export function savePdfDocument(doc: any, filename: string): void {
  const safeName = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  if (typeof window !== "undefined" && typeof document !== "undefined" && typeof doc?.output === "function") {
    const pdfBlob = doc.output("blob");
    if (pdfBlob instanceof Blob) {
      downloadBlobFile(pdfBlob, safeName, "application/pdf", 10_000);
      return;
    }
  }
  doc.save(safeName);
}

export interface PdfExportOptions {
  blindMode?: boolean;
  deferredSolutionsLocked?: boolean;
}

function resolveDisplayGrade(sub: SavedSubmission): string {
  if (isSubmissionPendingGrade(sub)) return "N.V.";
  return sub?.Voto_Suggerito || "N/A";
}

export function sanitizePdfText(text: string): string {
  if (!text) return "";

  let temp = String(text)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ldquo;|&rdquo;|&quot;/gi, '"')
    .replace(/&lsquo;|&rsquo;|&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&mdash;|&ndash;/gi, "-")
    .replace(/&hellip;/gi, "...")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&eacute;/g, "é")
    .replace(/&Eacute;/g, "É")
    .replace(/&agrave;/g, "à")
    .replace(/&Agrave;/g, "À")
    .replace(/&egrave;/g, "è")
    .replace(/&Egrave;/g, "È")
    .replace(/&igrave;/g, "ì")
    .replace(/&Igrave;/g, "Ì")
    .replace(/&ograve;/g, "ò")
    .replace(/&Ograve;/g, "Ò")
    .replace(/&ugrave;/g, "ù")
    .replace(/&Ugrave;/g, "Ù")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "");

  temp = temp
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\u2000-\u200A\u202F\u205F]/g, " ")
    .replace(/\u2026/g, "...")
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/[✅✔️✔]/g, "[SI] ")
    .replace(/[❌✖️✖🔴🚨🛑]/g, "[NO] ")
    .replace(/[⏱️⏰⏳]/g, "[TEMPO] ")
    .replace(/[⚠️💡⭐🌟📌🎯🔍🎓📘📖✏️📝⚙️🧪🩺💼🧠🧬]/g, "* ")
    .replace(/[➢➔➤➜→⇒🛈ℹ️]/g, "-> ")
    .replace(/←/g, "<- ")
    .replace(/↔/g, "<->")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/≠/g, "!=")
    .replace(/≈/g, "~=")
    .replace(/∞/g, "inf")
    .replace(/[•●▪]/g, "- ")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  let result = "";
  for (let i = 0; i < temp.length; i++) {
    const charCode = temp.charCodeAt(i);
    if (charCode <= 255) {
      result += temp.charAt(i);
    } else if (charCode >= 0x2010 && charCode <= 0x2015) {
      result += "-";
    } else {
      result += " ";
    }
  }
  return result;
}

export function createSubmissionPdfDoc(
  sub: SavedSubmission,
  jsPDFConstructor: any,
  options?: PdfExportOptions
) {
  const blindMode = Boolean(options?.blindMode);
  const deferredSolutionsLocked = Boolean(options?.deferredSolutionsLocked);
  const blindCode = getSubmissionBlindCode(sub);
  const isZeroPii = isZeroPiiSubmission(sub);
  const zeroPiiCode = extractZeroPiiCodeFromEntity(sub) || blindCode;
  const displayStudentName = blindMode ? `Studente ${blindCode}` : (sub.Nome || "Anonimo");
  const displayStudentEmail = blindMode
    ? "Identita anonimizzata (Correzione in Cieco GDPR)"
    : isZeroPii
      ? `Modalita Pseudonimizzazione (Codice ${zeroPiiCode})`
      : (sub.Email || "N/D");

  const doc = new jsPDFConstructor();
  let currentY = 20;
  const pageHeight = 275;

  const checkPageBreak = (neededHeight: number) => {
    if (currentY + neededHeight > pageHeight) {
      doc.addPage();
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(`Educational Architect | Report Esame - ${sanitizePdfText(displayStudentName)}`, 15, 12);
      doc.setDrawColor(230, 230, 230);
      doc.line(15, 14, 195, 14);
      currentY = 22;
    }
  };

  const writeText = (
    text: string,
    fontSize = 10,
    isBold = false,
    color: [number, number, number] = [30, 41, 59],
    xPos = 15
  ) => {
    if (!text) return;
    doc.setFont("Helvetica", isBold ? "bold" : "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const cleanStr = sanitizePdfText(text);
    const lines: string[] = doc.splitTextToSize(cleanStr, 195 - xPos);
    for (const line of lines) {
      checkPageBreak(5);
      doc.text(line, xPos, currentY);
      currentY += 5;
    }
  };

  const writeParagraphs = (
    rawText: string,
    fontSize = 10,
    color: [number, number, number] = [51, 65, 85],
    xPos = 15
  ) => {
    if (!rawText) return;
    const blocks = rawText.split(/\n+/);
    for (const block of blocks) {
      const trimmed = block.trim();
      if (!trimmed || /^[-_*]{3,}$/.test(trimmed)) continue;

      const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
      if (headingMatch) {
        checkPageBreak(10);
        writeText(headingMatch[1].trim(), Math.min(fontSize + 0.5, 11), true, [15, 23, 42], xPos);
        currentY += 1.5;
        continue;
      }

      const isListItem =
        trimmed.startsWith("-") ||
        trimmed.startsWith("*") ||
        trimmed.startsWith("•") ||
        /^\d+[.)]\s+/.test(trimmed);
      if (isListItem) {
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(fontSize);
        doc.setTextColor(color[0], color[1], color[2]);

        const cleanBlock = sanitizePdfText(stripPdfListMarker(trimmed));
        const lines: string[] = doc.splitTextToSize("-  " + cleanBlock, 195 - (xPos + 4));
        for (let j = 0; j < lines.length; j++) {
          checkPageBreak(5);
          const indentX = j === 0 ? xPos : xPos + 4;
          doc.text(lines[j], indentX, currentY);
          currentY += 5;
        }
        currentY += 1.5;
      } else {
        writeText(block, fontSize, false, color, xPos);
        currentY += 2;
      }
    }
  };

  // 1. PAGE HEADER
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(13, 148, 136);
  doc.text("EDUCATIONAL ARCHITECT", 15, currentY);
  currentY += 6;

  doc.setFont("Helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Report di Valutazione Cognitiva e Metacognitiva Autonoma", 15, currentY);
  currentY += 8;

  doc.setDrawColor(226, 232, 240);
  doc.line(15, currentY, 195, currentY);
  currentY += 10;

  // 2. DETTAGLIO STUDENTE CARD
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("Anagrafica & Informazioni Prova", 15, currentY);
  currentY += 6;

  doc.setFillColor(248, 250, 252);
  doc.rect(15, currentY, 180, 29, "F");

  doc.setFontSize(9);
  doc.setFont("Helvetica", "normal");
  doc.setTextColor(71, 85, 105);

  const resolvedClass = resolveSubmissionClass(sub);
  const classDisplay = resolvedClass === UNSPECIFIED_CLASS_LABEL ? "Non specificata" : resolvedClass;

  doc.text(`Studente: ${sanitizePdfText(displayStudentName)}`, 18, currentY + 6);
  doc.text(
    `${isZeroPii && !blindMode ? "Identificativo" : "Email"}: ${sanitizePdfText(displayStudentEmail)}`,
    18,
    currentY + 12
  );
  doc.text(`Classe / Sez.: ${sanitizePdfText(classDisplay)}`, 18, currentY + 18);
  doc.text(`Codice PIN: ${sanitizePdfText(sub.Pin || "N/D")}`, 18, currentY + 24);

  const dateStr = formatItalianDateTime(
    sub.Timestamp,
    "full",
    sub.Timestamp ? String(sub.Timestamp) : "N/D"
  );
  const filaText = sub.Assigned_Fila ? ` (Fila ${sub.Assigned_Fila})` : "";
  doc.text(sanitizePdfText(`Tipologia Prova: ${sub.Tipo || "N/D"}${filaText}`), 110, currentY + 6);
  doc.text(sanitizePdfText(`Data Svolgimento: ${dateStr}`), 110, currentY + 12);
  doc.text(
    sanitizePdfText(blindMode ? `Codice Cieco: ${blindCode}` : `Valutazione ID: ${sub.id || "N/D"}`),
    110,
    currentY + 18
  );
  if (deferredSolutionsLocked) {
    doc.text("Stato Soluzioni: Rilascio differito attivo", 110, currentY + 24);
  }

  currentY += 35;

  // 3. DASHBOARD DI PERFORMANCE
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("Dashboard delle Metriche & Valutazione", 15, currentY);
  currentY += 6;

  doc.setFillColor(241, 245, 249);
  doc.rect(15, currentY, 180, 28, "F");

  const resolvedGrade = resolveDisplayGrade(sub);
  const gradeIsPending = resolvedGrade === "N.V.";
  const isTeacherValidated = Boolean(sub.Convalida_Docente_At);
  const isRetouchedByTeacher = Boolean(
    sub.Voto_Originale_IA &&
      sub.Voto_Originale_IA.trim() !== "" &&
      sub.Voto_Originale_IA.trim() !== String(sub.Voto_Suggerito || "").trim()
  );
  const gradeText = gradeIsPending
    ? "N.V."
    : resolvedGrade === "N/A"
    ? "N/D"
    : resolvedGrade.includes("/10") || resolvedGrade.includes("(")
    ? sanitizePdfText(resolvedGrade)
    : sanitizePdfText(`${resolvedGrade}/10`);
  const gradeLabel = gradeIsPending
    ? "VOTO (IN ATTESA DI CORREZIONE)"
    : isTeacherValidated
    ? "VOTO CONVALIDATO DOCENTE"
    : "VOTO CONSIGLIATO IA";

  doc.setFont("Helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(gradeLabel, 20, currentY + 8);
  doc.setFontSize(gradeText.length > 10 ? 12.5 : 16);
  doc.setTextColor(gradeIsPending ? 185 : 13, gradeIsPending ? 28 : 148, gradeIsPending ? 28 : 136);
  doc.text(gradeText, 20, currentY + 18);
  if (!gradeIsPending && isRetouchedByTeacher) {
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(`Orig. IA: ${sub.Voto_Originale_IA}`), 20, currentY + 24);
  }

  doc.setFont("Helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text("AUTOVALUTAZIONE META.", 88, currentY + 8);
  const selfDisp = formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "- / 10", compact: true });
  doc.setFontSize(selfDisp.isNumeric || !sub.Autovalutazione ? 16 : 11);
  doc.setTextColor(79, 70, 229);
  doc.text(sanitizePdfText(selfDisp.text), 88, currentY + 18, { maxWidth: 56 });

  doc.setFont("Helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text("MONITORAGGIO INTEGRITÀ", 150, currentY + 8);
  doc.setFontSize(10);
  const totalViolations =
    (sub.AntiCopia_TabSwitch || 0) +
    (sub.AntiCopia_IncollaBloccato || 0) +
    (sub.AntiCopia_SchermoDiviso || 0);
  if (totalViolations > 0) {
    doc.setTextColor(180, 83, 9);
    doc.text(`Rilevato (${totalViolations} violazioni)`, 150, currentY + 18);
  } else {
    doc.setTextColor(5, 150, 105);
    doc.text("Ottima (0 anomalie)", 150, currentY + 18);
  }

  currentY += 36;

  // 3.5 FORMULA E DETTAGLIO CALCOLO VOTO
  const breakdown = deferredSolutionsLocked ? null : extractBreakdownFromSubmission(sub);
  if (breakdown) {
    doc.setFont("Courier", "bold");
    doc.setFontSize(8.5);
    const summaryLines: string[] = doc.splitTextToSize(sanitizePdfText(breakdown.formulaSummary || ""), 172);
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7.5);
    const explRaw = sanitizePdfText(breakdown.explanationLines[0] || "");
    const explLines: string[] = explRaw ? doc.splitTextToSize(explRaw, 172).slice(0, 2) : [];

    const boxHeight = 12 + summaryLines.length * 4.5 + (explLines.length > 0 ? explLines.length * 4 + 2 : 0);
    checkPageBreak(boxHeight + 4);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(15, currentY, 180, boxHeight, 2.5, 2.5, "FD");

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(`Composizione del Voto: ${sanitizePdfText(breakdown.formulaTitle || "")}`, 19, currentY + 6);

    let boxY = currentY + 12;
    doc.setFont("Courier", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(67, 56, 202);
    for (const sLine of summaryLines) {
      doc.text(sLine, 19, boxY);
      boxY += 4.5;
    }

    if (explLines.length > 0) {
      boxY += 1.5;
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      for (const eLine of explLines) {
        doc.text(eLine, 19, boxY);
        boxY += 4;
      }
    }

    currentY += boxHeight + 4;
  }

  const evalObj = safeParseJson(sub.Full_Evaluation);

  // 4. GIUDIZIO DIDATTICO COMPLESSIVO
  const generalFeedback = sub.Feedback_Generale || evalObj?.overallFeedback || evalObj?.openEndedEvaluation;
  if (generalFeedback) {
    checkPageBreak(15);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("Giudizio Didattico Complessivo", 15, currentY);
    currentY += 6;

    writeParagraphs(generalFeedback, 9.5, [30, 41, 59], 15);
    currentY += 6;
  }

  // 5. ERRORI PRINCIPALI (mascherati se soluzioni differite attive)
  const mainErrors = deferredSolutionsLocked ? "" : (sub.Errori_Principali || evalObj?.mainErrors);
  if (mainErrors) {
    checkPageBreak(15);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(220, 38, 38);
    doc.text("Errori Principali Evidenziati", 15, currentY);
    currentY += 6;

    writeParagraphs(mainErrors, 9.5, [185, 28, 28], 15);
    currentY += 6;
  }

  // 5.5 PIANO DI RECUPERO IA (mascherato se soluzioni differite attive)
  const recoveryPlan = deferredSolutionsLocked ? "" : sub.Piano_Recupero;
  if (recoveryPlan) {
    checkPageBreak(15);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(13, 148, 136);
    doc.text("Piano di Recupero Consigliato dall'IA", 15, currentY);
    currentY += 6;

    writeParagraphs(recoveryPlan, 9.5, [13, 148, 136], 15);
    currentY += 6;
  }

  // 6. DETTAGLI PUNTUALI DOMANDE E RISPOSTE
  checkPageBreak(25);
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("Dettaglio Risposte & Analisi Metacognitiva", 15, currentY);
  currentY += 6;

  const ansObj = safeParseJson(sub.Risposte_Studente) || {};
  const domandeObj = safeParseJson(sub.Domande_Esame);

  if (sub.Tipo === "Quiz") {
    const mcqList = collectExamMultipleChoice(domandeObj);
    const oeList = collectQuizOpenEnded(domandeObj);
    const details = evalObj?.openEndedDetails || [];

    if (mcqList.length > 0) {
      checkPageBreak(15);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text("A) Sezione Risposte a Scelta Multipla (Crocette)", 15, currentY);
      currentY += 6;

      mcqList.forEach((q: any, idx: number) => {
        const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
        const selectedOptText = sel.hasSelection
          ? sel.selectedText
          : "Risposta non data o mancante";

        checkPageBreak(18);
        writeText(`Domanda ${idx + 1}: ${q.question}`, 9, true, [51, 65, 85], 15);
        currentY += 1;

        const mcImg = resolveSafePdfRasterImage(domandeObj?.images?.[q.id]);
        if (mcImg) {
          checkPageBreak(70);
          try {
            doc.addImage(mcImg, resolveJsPdfImageFormat(mcImg), 18, currentY, 80, 60);
            currentY += 65;
          } catch {}
        }

        if (deferredSolutionsLocked || !sel.hasCorrectKey) {
          writeText(
            sel.hasSelection
              ? `[?] Selezione studente: "${selectedOptText}" (Chiave soluzioni differita / protetta)`
              : `[-] Risposta non data o mancante (Chiave soluzioni differita / protetta)`,
            8.5,
            false,
            [71, 85, 105],
            18
          );
        } else if (sel.isCorrect) {
          writeText(`[v] Tua selezione esatta: "${selectedOptText}"`, 8.5, false, [5, 150, 105], 18);
        } else {
          writeText(`[x] Tua selezione: "${selectedOptText}"`, 8.5, false, [185, 28, 28], 18);
          currentY += 1;
          writeText(`Opzione corretta: "${sel.correctText || "N/D"}"`, 8.5, false, [5, 150, 105], 18);
        }
        currentY += 4.5;
      });
      currentY += 2;
    }

    const oeEntries = buildSubjectiveReviewEntries(
      oeList,
      details,
      (id) => String(ansObj.oe?.[id] ?? ansObj.openEnded?.[id] ?? ""),
      (d) => d?.questionId ?? d?.id
    );
    if (oeEntries.length > 0) {
      checkPageBreak(15);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text("B) Sezione Sviluppo Domande Aperte & Correzione Didattica", 15, currentY);
      currentY += 6;

      oeEntries.forEach((entry: any, idx: number) => {
        const ansText = entry.answer || "Assente";
        const qMeta = entry.question;
        const itemLabel =
          Array.isArray(qMeta?.grid?.rows) && qMeta.grid.rows.length > 0
            ? `Griglia ${idx + 1}`
            : Array.isArray(qMeta?.choice?.options) && qMeta.choice.options.length > 0
            ? `Quesito a scelta ${idx + 1}`
            : qMeta?.scale && Number.isFinite(Number(qMeta.scale.low))
            ? `Scala ${idx + 1}`
            : qMeta?.inputType === "date" || qMeta?.inputType === "time" || qMeta?.inputType === "datetime"
            ? `Data/Ora ${idx + 1}`
            : `Domanda Aperta ${idx + 1}`;
        const questionText = entry.question?.question || `Quesito ${idx + 1}`;

        checkPageBreak(25);
        writeText(`${itemLabel}: ${questionText}`, 9, true, [15, 23, 42], 15);
        currentY += 1;

        const oeImg = resolveSafePdfRasterImage(domandeObj?.images?.[entry.id]);
        if (oeImg) {
          checkPageBreak(70);
          try {
            doc.addImage(oeImg, resolveJsPdfImageFormat(oeImg), 18, currentY, 80, 60);
            currentY += 65;
          } catch {}
        }

        const displayAnsText = ansText === "[VUOTO]" ? "Risposta non compilata o lasciata vuota (scena muta)" : ansText;
        if (displayAnsText.includes("\n")) {
          writeText("Risposta dello studente:", 8.5, true, [71, 85, 105], 15);
          for (const ansLine of displayAnsText.split(/\r?\n/)) {
            const trimmedLine = ansLine.trim();
            if (!trimmedLine) continue;
            writeText(trimmedLine, 8.5, false, [71, 85, 105], 18);
          }
        } else {
          writeText(`"Risposta dello studente: ${displayAnsText}"`, 8.5, false, [71, 85, 105], 15);
        }
        currentY += 1.5;

        if (entry.detail && isValidNumericScore(entry.detail.score)) {
          checkPageBreak(12);
          writeText(`Analisi Correttiva Tutor IA (Voto: ${entry.detail.score}/10):`, 8.5, true, [5, 122, 85], 15);
          currentY += 1;
          if (deferredSolutionsLocked) {
            writeText("Commento analitico riservato fino allo sblocco delle soluzioni differite.", 8.5, false, [100, 116, 139], 15);
          } else {
            writeParagraphs(entry.detail.feedback || "", 8.5, [30, 41, 59], 15);
          }
        } else {
          checkPageBreak(12);
          writeText('Valutazione IA non disponibile: la risposta va corretta dal docente (usa "Ricalcola Voto").', 8.5, true, [185, 28, 28], 15);
        }
        currentY += 4;
      });
    }
  } else {
    const sections = domandeObj?.sections || [];
    const details = evalObj?.reflectionDetails || [];
    const wbMcqList = collectExamMultipleChoice(domandeObj);

    if (wbMcqList.length > 0) {
      checkPageBreak(15);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text("Scelta Multipla del Workbook (Crocette)", 15, currentY);
      currentY += 6;

      wbMcqList.forEach((q: any, idx: number) => {
        const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
        const selectedOptText = sel.hasSelection
          ? sel.selectedText
          : "Risposta non data o mancante";

        checkPageBreak(18);
        writeText(`Domanda ${idx + 1}: ${q.question}`, 9, true, [51, 65, 85], 15);
        currentY += 1;

        const wbMcImg = resolveSafePdfRasterImage(domandeObj?.images?.[q.id]);
        if (wbMcImg) {
          checkPageBreak(70);
          try {
            doc.addImage(wbMcImg, resolveJsPdfImageFormat(wbMcImg), 18, currentY, 80, 60);
            currentY += 65;
          } catch {}
        }

        if (deferredSolutionsLocked || !sel.hasCorrectKey) {
          writeText(
            sel.hasSelection
              ? `[?] Selezione studente: "${selectedOptText}" (Chiave soluzioni differita / protetta)`
              : `[-] Risposta non data o mancante (Chiave soluzioni differita / protetta)`,
            8.5,
            false,
            [71, 85, 105],
            18
          );
        } else if (sel.isCorrect) {
          writeText(`[v] Tua selezione esatta: "${selectedOptText}"`, 8.5, false, [5, 150, 105], 18);
        } else {
          writeText(`[x] Tua selezione: "${selectedOptText}"`, 8.5, false, [185, 28, 28], 18);
          currentY += 1;
          writeText(`Opzione corretta: "${sel.correctText || "N/D"}"`, 8.5, false, [5, 150, 105], 18);
        }
        currentY += 4.5;
      });
      currentY += 3;
    }

    const allFibItems: Array<{ fib: any; label: string }> = [
      ...(Array.isArray(domandeObj?.fillInTheBlank)
        ? domandeObj.fillInTheBlank.map((fib: any, idx: number) => ({
            fib,
            label: `Esercizio ${idx + 1} (Generale)`,
          }))
        : []),
      ...sections.flatMap((sec: any, secIdx: number) =>
        Array.isArray(sec?.fillInTheBlank)
          ? sec.fillInTheBlank.map((fib: any, fIdx: number) => ({
              fib,
              label: `Esercizio ${fIdx + 1} (Sezione ${secIdx + 1})`,
            }))
          : []
      ),
    ];

    if (allFibItems.length > 0) {
      checkPageBreak(15);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text("A) Verifiche di Completamento Terminologico (Fill-in-the-Blank)", 15, currentY);
      currentY += 6;

      allFibItems.forEach(({ fib, label }) => {
        const rawVal = ansObj.wbFib?.[fib.id] ?? ansObj.fib?.[fib.id];
        const val = typeof rawVal === "string" ? rawVal : rawVal?.[0] || "";
        const expected = extractFibExpected(fib);
        const hasKey = !deferredSolutionsLocked && Boolean(expected);
        const isCorrect = hasKey && isFibAnswerCorrect(val, expected, fib.sentence);
        const { before, after } = getFibSentenceParts(fib.sentence, expected);
        const statusLabel = !hasKey ? "Chiave protetta" : isCorrect ? "Corretto" : "Errato";
        const fullText = `${before} [Inserito: ${val || "____"} (${statusLabel})] ${after}`;

        checkPageBreak(15);
        writeText(`${label}:`, 9, true, [51, 65, 85], 15);
        currentY += 1;

        const fibImg = resolveSafePdfRasterImage(domandeObj?.images?.[fib.id]);
        if (fibImg) {
          checkPageBreak(70);
          try {
            doc.addImage(fibImg, resolveJsPdfImageFormat(fibImg), 18, currentY, 80, 60);
            currentY += 65;
          } catch {}
        }

        writeText(fullText, 8.5, false, [71, 85, 105], 15);
        currentY += 1;
        writeText(
          `Soluzioni ammesse: ${hasKey ? expected : "Protette / non disponibili"}`,
          8,
          false,
          [100, 116, 139],
          18
        );
        currentY += 5;
      });
      currentY += 3;
    }

    const rqList = collectWorkbookReflections(domandeObj);
    const rqEntries = buildSubjectiveReviewEntries(
      rqList,
      details,
      (id) => String(ansObj.wbRq?.[id] ?? ansObj.oe?.[id] ?? ""),
      (d) => d?.id ?? d?.questionId
    );
    if (rqEntries.length > 0) {
      checkPageBreak(15);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text("B) Domande di Riflessione Critica & Metacognitiva", 15, currentY);
      currentY += 6;

      rqEntries.forEach((entry: any, idx: number) => {
        const ansText = entry.answer || "Assente";
        const questionText = entry.question?.question || `Riflessione Critica ${idx + 1}`;

        checkPageBreak(25);
        writeText(`Quesito: ${questionText}`, 9, true, [15, 23, 42], 15);
        currentY += 1;

        const reflImg = resolveSafePdfRasterImage(domandeObj?.images?.[entry.id]);
        if (reflImg) {
          checkPageBreak(70);
          try {
            doc.addImage(reflImg, resolveJsPdfImageFormat(reflImg), 18, currentY, 80, 60);
            currentY += 65;
          } catch {}
        }

        const displayAnsText = ansText === "[VUOTO]" ? "Risposta non data o lasciata vuota" : ansText;
        writeText(`"Risposta dello studente: ${displayAnsText}"`, 8.5, false, [71, 85, 105], 15);
        currentY += 1.5;

        if (entry.detail && isValidNumericScore(entry.detail.score)) {
          checkPageBreak(12);
          writeText(`Feedback Didattico Customizzato (Punteggio: ${entry.detail.score}/10):`, 8.5, true, [5, 122, 85], 15);
          currentY += 1;
          if (deferredSolutionsLocked) {
            writeText("Commento analitico riservato fino allo sblocco delle soluzioni differite.", 8.5, false, [100, 116, 139], 15);
          } else {
            writeParagraphs(entry.detail.feedback || "", 8.5, [30, 41, 59], 15);
          }
        } else {
          checkPageBreak(12);
          writeText('Valutazione IA non disponibile: la riflessione va corretta dal docente (usa "Ricalcola Voto").', 8.5, true, [185, 28, 28], 15);
        }
        currentY += 4;
      });
    }
  }

  // 7. FOOTER PAGE SIGNATURE & GDPR / HUMAN-IN-THE-LOOP AUDIT
  checkPageBreak(24);
  currentY += 8;
  doc.setDrawColor(226, 232, 240);
  doc.line(15, currentY, 195, currentY);
  currentY += 6;
  doc.setFont("Helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const piiCount = Number(sub.PII_Oscurate_Count || 0);
  const oralCount = Number(sub.Oral_Answers_Count || 0);
  let convalidaText = "Valutazione in attesa di convalida esplicita del docente";
  if (sub.Convalida_Docente_At) {
    const formattedDate = formatItalianDateTime(sub.Convalida_Docente_At, "full", "data registrata");
    const teacherSuffix =
      !blindMode && sub.Convalida_Docente_Email ? ` (${sub.Convalida_Docente_Email})` : "";
    convalidaText = `Convalida docente: ${formattedDate}${teacherSuffix}`;
  }
  const oralSegment = oralCount > 0 ? ` | Risposte orali BES: ${oralCount}` : "";
  const auditFooterText = sanitizePdfText(
    `Pseudonimo IA: ${blindCode} | PII filtrate al prompt: ${piiCount}${oralSegment} | ${convalidaText}`
  );
  const auditFooterLines: string[] = doc.splitTextToSize(auditFooterText, 180);
  for (const footerLine of auditFooterLines) {
    checkPageBreak(5);
    doc.text(footerLine, 15, currentY);
    currentY += 4;
  }
  currentY += 1;
  doc.setFont("Helvetica", "italic");
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text("Firmato digitalmente e certificato da Educational Architect AI Engine. Conservare per il quaderno dei feedback scolastici.", 15, currentY);

  return doc;
}

export async function exportSubmissionPdf(
  sub: SavedSubmission,
  options?: PdfExportOptions
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const blindMode = Boolean(options?.blindMode);
  const doc = createSubmissionPdfDoc(sub, jsPDF, {
    blindMode,
    deferredSolutionsLocked: Boolean(options?.deferredSolutionsLocked),
  });
  const blindSlug = sanitizeFilenameSlug(getSubmissionBlindCode(sub), "studente");
  const formattedName = blindMode
    ? blindSlug
    : sanitizeFilenameSlug(sub.Nome, "studente");
  const pinSlug = sanitizeFilenameSlug(sub.Pin, "esame");
  savePdfDocument(doc, `esito_ea_${formattedName}_pin_${pinSlug}.pdf`);
}

export async function exportSubmissionsZip(
  subsToExport: SavedSubmission[],
  zipBaseName: string,
  onProgress: (current: number, total: number) => void,
  options?: PdfExportOptions
): Promise<string> {
  const [{ jsPDF }, JSZipModule] = await Promise.all([
    import("jspdf"),
    import("jszip"),
  ]);
  const JSZip = (JSZipModule as any).default || JSZipModule;
  const zip = new JSZip();
  const blindMode = Boolean(options?.blindMode);
  const deferredSolutionsLocked = Boolean(options?.deferredSolutionsLocked);

  const usedFilenames = new Map<string, number>();

  for (let i = 0; i < subsToExport.length; i++) {
    const sub = subsToExport[i];
    onProgress(i + 1, subsToExport.length);

    if (i % 2 === 0) {
      await new Promise((r) => setTimeout(r, 15));
    }

    const doc = createSubmissionPdfDoc(sub, jsPDF, { blindMode, deferredSolutionsLocked });
    const arrayBuffer = doc.output("arraybuffer");

    const rawName = blindMode
      ? sanitizeFilenameSlug(getSubmissionBlindCode(sub), "studente")
      : sanitizeFilenameSlug(sub.Nome, "studente");
    const pinPart = sanitizeFilenameSlug(sub.Pin, "esame");
    const baseFilename = `esito_${rawName}_pin_${pinPart}`;
    const count = usedFilenames.get(baseFilename) || 0;
    usedFilenames.set(baseFilename, count + 1);
    const finalFilename = count > 0 ? `${baseFilename}_${count + 1}.pdf` : `${baseFilename}.pdf`;

    zip.file(finalFilename, arrayBuffer);
  }

  const zipBlob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const cleanZipName = sanitizeFilenameSlug(zipBaseName, "verifiche_classe");
  downloadBlobFile(zipBlob, `${cleanZipName}.zip`, "application/zip", 15_000);

  return cleanZipName;
}

export interface BlankExamPaperOptions {
  title?: string;
  trackLabel?: string;
  includeTeacherKeyPage?: boolean;
}

export function createBlankExamPaperPdfDoc(
  examObj: any,
  jsPDFConstructor: any,
  options?: BlankExamPaperOptions
) {
  if (!examObj || typeof examObj !== "object") {
    throw new Error("Struttura verifica non valida per l'esportazione PDF.");
  }
  const doc = new jsPDFConstructor();
  const pageHeight = 278;
  const title = String(options?.title || examObj.title || "Verifica Scritta").trim();
  const trackLabel = String(options?.trackLabel || "").trim();
  const isWorkbook = isWorkbookExamData(examObj);
  let currentY = 18;

  const checkBreak = (neededHeight: number) => {
    if (currentY + neededHeight > pageHeight) {
      doc.addPage();
      currentY = 18;
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        sanitizePdfText(`${title}${trackLabel ? ` | ${trackLabel}` : ""} - Foglio Studente`),
        15,
        11
      );
      doc.setDrawColor(226, 232, 240);
      doc.line(15, 13, 195, 13);
      currentY = 20;
      return true;
    }
    return false;
  };

  const writeWrapped = (
    text: string,
    fontSize = 10,
    isBold = false,
    color: [number, number, number] = [15, 23, 42],
    xPos = 15,
    lineStep = 4.8
  ) => {
    if (!text) return;
    doc.setFont("Helvetica", isBold ? "bold" : "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const cleanStr = sanitizePdfText(text);
    const lines: string[] = doc.splitTextToSize(cleanStr, 195 - xPos);
    for (const line of lines) {
      checkBreak(lineStep + 1);
      doc.text(line, xPos, currentY);
      currentY += lineStep;
    }
  };

  const renderQuestionImage = (qId?: string | number) => {
    if (qId === undefined || qId === null || String(qId) === "") return;
    const imgData = resolveSafePdfRasterImage(examObj?.images?.[String(qId)]);
    if (!imgData) return;
    checkBreak(58);
    try {
      doc.addImage(imgData, resolveJsPdfImageFormat(imgData), 18, currentY, 72, 52);
      currentY += 56;
    } catch {
      // Ignore malformed data URLs during PDF export
    }
  };

  const drawWritingLines = (numLines: number) => {
    doc.setDrawColor(203, 213, 225);
    for (let i = 0; i < numLines; i++) {
      checkBreak(8);
      currentY += 6.5;
      doc.line(18, currentY, 192, currentY);
    }
    currentY += 4;
  };

  const renderIntroBlocks = (q: any) => {
    if (!Array.isArray(q?.introBlocks) || q.introBlocks.length === 0) return;
    for (const blk of q.introBlocks) {
      const bTitle = typeof blk?.title === "string" ? blk.title.trim() : "";
      const bBody = typeof blk?.body === "string" ? blk.body.trim() : "";
      if (!bTitle && !bBody) continue;
      checkBreak(12);
      if (bTitle) writeWrapped(bTitle, 9.5, true, [30, 64, 175], 16, 4.6);
      if (bBody) writeWrapped(bBody, 8.8, false, [71, 85, 105], 16, 4.4);
      currentY += 1.5;
    }
  };

  // Header Banner
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(15, 14, 180, 28, 2, 2, "FD");
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(79, 70, 229);
  doc.text("I.I.S.S. FERRARIS - FERMI | TRACCIA VERIFICA CARTACEA", 20, 21);
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(title).slice(0, 68), 20, 28);
  doc.setFont("Helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    sanitizePdfText(
      `Tipologia: ${isWorkbook ? "Workbook / Quaderno" : "Verifica / Quiz"}${trackLabel ? `   |   ${trackLabel}` : ""}`
    ),
    20,
    34
  );
  doc.text("Cognome e Nome: _______________________________  Classe: ______  Data: ____/____/______", 20, 39.5);
  currentY = 49;

  if (typeof examObj.description === "string" && examObj.description.trim()) {
    writeWrapped(examObj.description.trim(), 9.2, false, [51, 65, 85], 15, 4.6);
    currentY += 3;
  }

  const mcKeyEntries: Array<{ num: number; question: string; letter: string; text: string }> = [];
  const fibKeyEntries: Array<{ num: number; answer: string }> = [];
  let mcCounter = 0;
  let fibCounter = 0;
  let unifiedCounter = 0;

  const renderSingleMc = (q: any, displayNum?: number) => {
    mcCounter++;
    const numToShow = displayNum ?? mcCounter;
    renderIntroBlocks(q);
    checkBreak(20);
    const reqMark = q?.required === true ? " (obbligatoria)" : "";
    writeWrapped(`${numToShow}. ${String(q?.question || "")}${reqMark}`, 10, true, [15, 23, 42], 15, 4.8);
    if (typeof q?.description === "string" && q.description.trim()) {
      writeWrapped(q.description.trim(), 8.8, false, [100, 116, 139], 18, 4.3);
    }
    renderQuestionImage(q?.id);
    const opts = Array.isArray(q?.options) ? q.options : [];
    opts.forEach((opt: string, oIdx: number) => {
      const letter = pdfOptionLabel(oIdx);
      writeWrapped(`[  ] ${letter}) ${String(opt)}`, 9.5, false, [51, 65, 85], 20, 4.6);
    });
    const mcEval = evaluateMcSelection(q, 0);
    const correctIdx = mcEval.hasCorrectKey && mcEval.correctIndex !== null ? mcEval.correctIndex : null;
    if (correctIdx !== null) {
      mcKeyEntries.push({
        num: numToShow,
        question: String(q?.question || ""),
        letter: pdfOptionLabel(correctIdx),
        text: String(opts[correctIdx] || ""),
      });
    }
    currentY += 3;
  };

  const renderGridTable = (rows: string[], cols: string[], gridType: string) => {
    const tableX = 15;
    const tableW = 180;
    const colCount = Math.min(cols.length, 8);
    const visibleCols = cols.slice(0, colCount);
    const colW = Math.min(26, Math.max(15, Math.floor((tableW * 0.56) / Math.max(1, colCount))));
    const rowLabelW = tableW - colW * colCount;
    const marker = gridType === "CHECKBOX" ? "[  ]" : "(  )";

    const drawGridHeader = () => {
      const headerFontSize = colCount >= 5 ? 7.2 : 8;
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(headerFontSize);
      const colHeaderLines = visibleCols.map((c) => doc.splitTextToSize(sanitizePdfText(c), colW - 2));
      const maxHeaderLines = Math.max(1, ...colHeaderLines.map((l) => l.length));
      const headerH = Math.max(7.5, maxHeaderLines * 3.6 + 2.5);
      checkBreak(headerH + 8);

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(tableX, currentY, tableW, headerH, "FD");
      doc.setTextColor(30, 41, 59);
      doc.text("Voce", tableX + 2, currentY + 4.5);

      visibleCols.forEach((_c, cIdx) => {
        const cx = tableX + rowLabelW + cIdx * colW;
        doc.line(cx, currentY, cx, currentY + headerH);
        const lines = colHeaderLines[cIdx];
        lines.forEach((line: string, lIdx: number) => {
          doc.text(line, cx + colW / 2, currentY + 4 + lIdx * 3.5, { align: "center" });
        });
      });
      currentY += headerH;
    };

    drawGridHeader();

    rows.forEach((rowLabel, rIdx) => {
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8.5);
      const labelText = sanitizePdfText(`${rIdx + 1}. ${rowLabel}`);
      const wrappedLabel: string[] = doc.splitTextToSize(labelText, rowLabelW - 4);
      const rowH = Math.max(6.8, wrappedLabel.length * 4 + 2.2);

      if (checkBreak(rowH + 2)) {
        drawGridHeader();
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(8.5);
      }

      if (rIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(tableX, currentY, tableW, rowH, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(tableX, currentY, tableW, rowH, "S");

      doc.setTextColor(15, 23, 42);
      wrappedLabel.forEach((line: string, lIdx: number) => {
        doc.text(line, tableX + 2, currentY + 4.4 + lIdx * 4);
      });

      visibleCols.forEach((_c, cIdx) => {
        const cx = tableX + rowLabelW + cIdx * colW;
        doc.line(cx, currentY, cx, currentY + rowH);
        doc.setTextColor(100, 116, 139);
        doc.text(marker, cx + colW / 2, currentY + rowH / 2 + 1.2, { align: "center" });
      });
      currentY += rowH;
    });
    currentY += 3.5;
  };

  const renderSingleOpenOrStructured = (oe: any, displayNum: number) => {
    renderIntroBlocks(oe);
    checkBreak(20);
    const reqMark = oe?.required === true ? " (obbligatoria)" : "";
    writeWrapped(`${displayNum}. ${String(oe?.question || "")}${reqMark}`, 10, true, [15, 23, 42], 15, 4.8);
    if (typeof oe?.description === "string" && oe.description.trim()) {
      writeWrapped(oe.description.trim(), 8.8, false, [100, 116, 139], 18, 4.3);
    }
    renderQuestionImage(oe?.id);

    const gridRows: string[] = Array.isArray(oe?.grid?.rows) ? oe.grid.rows : [];
    const gridCols: string[] = Array.isArray(oe?.grid?.columns) ? oe.grid.columns : [];
    if (gridRows.length > 0 && gridCols.length > 0) {
      renderGridTable(gridRows, gridCols, String(oe.grid.type || "RADIO").toUpperCase());
      return;
    }

    const choiceOpts: string[] = Array.isArray(oe?.choice?.options) ? oe.choice.options : [];
    if (choiceOpts.length > 0) {
      const cType = String(oe.choice.type || "RADIO").toUpperCase();
      const box = cType === "CHECKBOX" ? "[  ]" : "(  )";
      choiceOpts.forEach((opt: string) => {
        writeWrapped(`${box} ${String(opt)}`, 9.5, false, [51, 65, 85], 20, 4.6);
      });
      if (oe.choice.hasOther === true) {
        writeWrapped(`${box} Altro: ____________________________________________`, 9.5, false, [51, 65, 85], 20, 4.8);
      }
      currentY += 2.5;
      return;
    }

    if (oe?.scale && Number.isFinite(Number(oe.scale.low)) && Number.isFinite(Number(oe.scale.high))) {
      const low = Math.round(Number(oe.scale.low));
      const high = Math.min(low + 10, Math.round(Number(oe.scale.high)));
      const nums: string[] = [];
      for (let v = low; v <= high; v++) nums.push(`( ${v} )`);
      const lowLbl = oe.scale.lowLabel ? `${oe.scale.lowLabel}   ` : "";
      const highLbl = oe.scale.highLabel ? `   ${oe.scale.highLabel}` : "";
      writeWrapped(`${lowLbl}${nums.join("   ")}${highLbl}`, 9.3, false, [51, 65, 85], 18, 5);
      currentY += 2.5;
      return;
    }

    if (oe?.inputType === "date") {
      writeWrapped("Data:   ____  /  ____  /  ________", 9.5, false, [51, 65, 85], 18, 5);
      currentY += 2.5;
      return;
    }
    if (oe?.inputType === "time") {
      writeWrapped("Ora:   ____  :  ____", 9.5, false, [51, 65, 85], 18, 5);
      currentY += 2.5;
      return;
    }
    if (oe?.inputType === "datetime") {
      writeWrapped("Data e ora:   ____ / ____ / ________   alle   ____ : ____", 9.5, false, [51, 65, 85], 18, 5);
      currentY += 2.5;
      return;
    }

    drawWritingLines(oe?.shortAnswer === true ? 2 : 5);
  };

  const renderMcBlock = (mcList: any[], sectionHeading?: string) => {
    if (!Array.isArray(mcList) || mcList.length === 0) return;
    checkBreak(14);
    writeWrapped(sectionHeading || "SEZIONE A - DOMANDE A SCELTA MULTIPLA", 10.5, true, [30, 41, 59], 15, 5.2);
    currentY += 2;
    mcList.forEach((q: any) => renderSingleMc(q));
  };

  const preserveOrder = examObj.preserveOrder === true && !isWorkbook;

  if (preserveOrder) {
    const rootCombined = [
      ...(Array.isArray(examObj.multipleChoice) ? examObj.multipleChoice.map((q: any, i: number) => ({ kind: "mc" as const, q, order: typeof q?.order === "number" ? q.order : i })) : []),
      ...(Array.isArray(examObj.openEnded) ? examObj.openEnded.map((q: any, i: number) => ({ kind: "oe" as const, q, order: typeof q?.order === "number" ? q.order : 10000 + i })) : []),
    ].sort((a, b) => a.order - b.order);
    rootCombined.forEach((item) => {
      unifiedCounter++;
      if (item.kind === "mc") renderSingleMc(item.q, unifiedCounter);
      else renderSingleOpenOrStructured(item.q, unifiedCounter);
    });
  } else {
    if (Array.isArray(examObj.multipleChoice) && examObj.multipleChoice.length > 0) {
      renderMcBlock(examObj.multipleChoice, "PARTE OGGETTIVA - SCELTA MULTIPLA");
    }

    if (Array.isArray(examObj.fillInTheBlank) && examObj.fillInTheBlank.length > 0) {
      checkBreak(14);
      writeWrapped("COMPLETAMENTO TERMINI (GENERALE):", 10, true, [30, 41, 59], 15, 5);
      currentY += 1.5;
      examObj.fillInTheBlank.forEach((fib: any) => {
        fibCounter++;
        const resolvedAns = extractFibExpected(fib);
        const { before, after } = getFibSentenceParts(fib?.sentence || "", resolvedAns);
        const maskedSentence = `${fibCounter}. ${before} ________________ ${after}`;
        writeWrapped(maskedSentence, 9.5, false, [30, 41, 59], 17, 4.8);
        renderQuestionImage(fib?.id);
        fibKeyEntries.push({
          num: fibCounter,
          answer: resolvedAns || "N/D",
        });
        currentY += 1.5;
      });
      currentY += 2;
    }

    const rootOpenEnded = Array.isArray(examObj.openEnded) ? examObj.openEnded : [];
    if (rootOpenEnded.length > 0) {
      const hasStructuredRoot = rootOpenEnded.some((oe: any) => oe?.choice || oe?.grid || oe?.scale || oe?.inputType);
      checkBreak(16);
      writeWrapped(hasStructuredRoot ? "QUESITI E DOMANDE APERTE" : "DOMANDE A RISPOSTA APERTA", 10.5, true, [30, 41, 59], 15, 5.2);
      currentY += 2;
      rootOpenEnded.forEach((oe: any, idx: number) => {
        renderSingleOpenOrStructured(oe, idx + 1);
      });
    }
  }

  const rootReflections = Array.isArray(examObj.reflectionQuestions) ? examObj.reflectionQuestions : [];
  if (rootReflections.length > 0) {
    checkBreak(16);
    writeWrapped("RIFLESSIONI CRITICHE", 10.5, true, [30, 41, 59], 15, 5.2);
    currentY += 2;
    rootReflections.forEach((rq: any, idx: number) => {
      checkBreak(24);
      writeWrapped(`${idx + 1}. ${String(rq?.question || "")}`, 10, true, [15, 23, 42], 15, 4.8);
      renderQuestionImage(rq?.id);
      drawWritingLines(5);
    });
  }

  const sections = Array.isArray(examObj.sections) ? examObj.sections : [];
  sections.forEach((sec: any, sIdx: number) => {
    checkBreak(18);
    writeWrapped(`SEZIONE ${sIdx + 1}: ${String(sec?.title || "Modulo")}`, 11, true, [5, 122, 85], 15, 5.4);
    currentY += 1;

    if (typeof sec?.description === "string" && sec.description.trim()) {
      writeWrapped(sec.description.trim(), 9.2, false, [71, 85, 105], 15, 4.6);
      currentY += 2;
    }

    if (sec?.sintesi) {
      writeWrapped(String(sec.sintesi), 9.5, false, [51, 65, 85], 15, 4.6);
      currentY += 2.5;
    }

    if (preserveOrder) {
      const secCombined = [
        ...(Array.isArray(sec?.multipleChoice) ? sec.multipleChoice.map((q: any, i: number) => ({ kind: "mc" as const, q, order: typeof q?.order === "number" ? q.order : i })) : []),
        ...(Array.isArray(sec?.openEnded) ? sec.openEnded.map((q: any, i: number) => ({ kind: "oe" as const, q, order: typeof q?.order === "number" ? q.order : 10000 + i })) : []),
      ].sort((a, b) => a.order - b.order);
      secCombined.forEach((item) => {
        unifiedCounter++;
        if (item.kind === "mc") renderSingleMc(item.q, unifiedCounter);
        else renderSingleOpenOrStructured(item.q, unifiedCounter);
      });
    } else {
      if (Array.isArray(sec?.multipleChoice) && sec.multipleChoice.length > 0) {
        renderMcBlock(sec.multipleChoice, `Scelta multipla - Sezione ${sIdx + 1}`);
      }

      if (Array.isArray(sec?.fillInTheBlank) && sec.fillInTheBlank.length > 0) {
        checkBreak(14);
        writeWrapped("Completamento termini (Fill-in-the-Blank):", 10, true, [30, 41, 59], 15, 5);
        currentY += 1.5;
        sec.fillInTheBlank.forEach((fib: any) => {
          fibCounter++;
          const resolvedAns = extractFibExpected(fib);
          const { before, after } = getFibSentenceParts(fib?.sentence || "", resolvedAns);
          const maskedSentence = `${fibCounter}. ${before} ________________ ${after}`;
          writeWrapped(maskedSentence, 9.5, false, [30, 41, 59], 17, 4.8);
          renderQuestionImage(fib?.id);
          fibKeyEntries.push({
            num: fibCounter,
            answer: resolvedAns || "N/D",
          });
          currentY += 1.5;
        });
        currentY += 2;
      }

      if (Array.isArray(sec?.openEnded) && sec.openEnded.length > 0) {
        const hasStructuredSec = sec.openEnded.some((oe: any) => oe?.choice || oe?.grid || oe?.scale || oe?.inputType);
        checkBreak(14);
        writeWrapped(hasStructuredSec ? "Quesiti della sezione:" : "Domande aperte:", 10, true, [30, 41, 59], 15, 5);
        currentY += 1;
        sec.openEnded.forEach((oe: any, oIdx: number) => {
          renderSingleOpenOrStructured(oe, oIdx + 1);
        });
      }
    }

    if (Array.isArray(sec?.reflectionQuestions) && sec.reflectionQuestions.length > 0) {
      checkBreak(14);
      writeWrapped("Riflessioni critiche:", 10, true, [30, 41, 59], 15, 5);
      currentY += 1;
      sec.reflectionQuestions.forEach((rq: any, rIdx: number) => {
        checkBreak(22);
        writeWrapped(`${rIdx + 1}. ${String(rq?.question || "")}`, 10, true, [15, 23, 42], 15, 4.8);
        renderQuestionImage(rq?.id);
        drawWritingLines(5);
      });
    }
  });

  if (options?.includeTeacherKeyPage !== false && (mcKeyEntries.length > 0 || fibKeyEntries.length > 0)) {
    doc.addPage();
    currentY = 20;
    writeWrapped("CHIAVE RISPOSTE PER IL DOCENTE (FOGLIO STACCATO)", 12, true, [5, 122, 85], 15, 5.5);
    writeWrapped(`${title}${trackLabel ? ` - ${trackLabel}` : ""}`, 9.5, false, [100, 116, 139], 15, 4.8);
    currentY += 4;

    if (mcKeyEntries.length > 0) {
      writeWrapped("Soluzioni Scelta Multipla:", 10.5, true, [15, 23, 42], 15, 5);
      mcKeyEntries.forEach((k) => {
        writeWrapped(`${k.num}. Risposta ${k.letter} (${k.text})`, 9.5, false, [30, 41, 59], 18, 4.6);
      });
      currentY += 4;
    }

    if (fibKeyEntries.length > 0) {
      writeWrapped("Soluzioni Completamento Termini (FIB):", 10.5, true, [15, 23, 42], 15, 5);
      fibKeyEntries.forEach((k) => {
        writeWrapped(`${k.num}. ${k.answer}`, 9.5, false, [30, 41, 59], 18, 4.6);
      });
    }
  }

  return doc;
}

/**
 * Generates a clean, printable A4 blank exam worksheet PDF (with an optional
 * detached final teacher answer-key page) suitable for offline classroom testing
 * or BES/DSA paper accommodations.
 */
export async function exportBlankExamPaperPdf(
  examObj: any,
  options?: BlankExamPaperOptions
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = createBlankExamPaperPdfDoc(examObj, jsPDF, options);
  const title = String(options?.title || examObj?.title || "Verifica Scritta").trim();
  const trackLabel = String(options?.trackLabel || "").trim();
  const slug = (title || "traccia_verifica")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const trackSlug = trackLabel
    ? "_" + trackLabel.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    : "";
  savePdfDocument(doc, `traccia_${slug}${trackSlug}.pdf`);
}

export interface ExamLedgerPdfOptions {
  examTitle?: string;
  pin?: string;
  blindMode?: boolean;
  filterLabel?: string;
  includeSignature?: boolean;
  sessions?: ExamLedgerSessionRef[];
}

/**
 * Shared vertical geometry (in mm) for every class ledger ("Tabellone") PDF table.
 * Keeping `firstRowBaselineOffsetMm - rowTopPaddingMm >= headerHeightMm + 1.0`
 * guarantees that row #1 on page 1 and after every page break sits cleanly below
 * the dark header bar with comfortable whitespace.
 */
export function resolveJsPdfImageFormat(src: string): "PNG" | "JPEG" | "WEBP" {
  const lower = String(src || "").toLowerCase();
  if (lower.includes("image/webp")) return "WEBP";
  if (lower.includes("image/jpeg") || lower.includes("image/jpg")) return "JPEG";
  return "PNG";
}

export function stripPdfListMarker(line: string): string {
  return String(line || "")
    .trim()
    .replace(/^(?:[-*•]|\d+[.)])\s+/, "");
}

export const CLASS_LEDGER_TABLE_LAYOUT = {
  headerHeightMm: 7.5,
  headerTextOffsetMm: 5.1,
  firstRowBaselineOffsetMm: 13.0,
  rowHeightMm: 6.2,
  rowTopPaddingMm: 3.8,
} as const;

/**
 * Generates an official A4 printable class council ledger ("Tabellone / Verbale della Prova")
 * summarizing mean, median, pass rate, grade distribution, Fila A/B equity, and student rows.
 */
export async function exportExamLedgerPdf(
  submissions: SavedSubmission[],
  options?: ExamLedgerPdfOptions
): Promise<void> {
  const summary = buildExamLedgerSummary(submissions, options);
  if (summary.totalStudents === 0) {
    throw new Error("Nessuna consegna disponibile per generare il tabellone PDF.");
  }

  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const pageHeight = 278;
  let currentY = 18;

  const checkBreak = (neededHeight: number) => {
    if (currentY + neededHeight > pageHeight) {
      doc.addPage();
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        sanitizePdfText(`Tabellone Prova | ${summary.examTitle} | PIN ${summary.pin}`),
        14,
        11
      );
      doc.setDrawColor(226, 232, 240);
      doc.line(14, 13, 196, 13);
      currentY = 20;
    }
  };

  // Header
  doc.setFont("Helvetica", "normal");
  doc.setFontSize(8.5);
  const metaLineText = sanitizePdfText(
    `PIN: ${summary.pin}  |  Tipo: ${summary.tipo}  |  Classi: ${summary.classes.join(", ")}  |  Filtro: ${summary.filterLabel}${
      summary.blindMode ? "  |  GDPR CIECO" : ""
    }`
  );
  const wrappedMetaLines: string[] = doc.splitTextToSize(metaLineText, 174).slice(0, 2);
  const headerBoxHeight = wrappedMetaLines.length > 1 ? 32 : 28;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, 14, 182, headerBoxHeight, 2.5, 2.5, "FD");

  doc.setFont("Helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(5, 122, 85);
  doc.text("EDUCATIONAL ARCHITECT | VERBALE E TABELLONE SCRUTINIO PROVA", 18, 21);

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(summary.examTitle).slice(0, 64), 18, 28);

  doc.setFont("Helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  let metaY = 34.5;
  wrappedMetaLines.forEach((ln) => {
    doc.text(ln, 18, metaY);
    metaY += 4.2;
  });
  doc.text(
    sanitizePdfText(`Generato il ${new Date().toLocaleString("it-IT")}  |  Studenti: ${summary.totalStudents}  |  Convalidati: ${summary.validatedCount}/${summary.totalStudents}`),
    18,
    metaY + 0.8
  );

  currentY = 14 + headerBoxHeight + 6;

  // KPI strip
  const avgFormatted =
    summary.distribution.meanGrade !== null
      ? formatItalianScholasticGrade(summary.distribution.meanGrade)
      : "N.V.";
  const medFormatted =
    summary.distribution.medianGrade !== null
      ? formatItalianScholasticGrade(summary.distribution.medianGrade)
      : "N.V.";
  const passText =
    summary.distribution.passRate !== null
      ? `${summary.distribution.passRate}% (${summary.distribution.passCount}/${summary.distribution.gradedCount})`
      : "N.V.";

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, currentY, 182, 18, 2, 2, "F");
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("MEDIA CLASSE", 18, currentY + 5.5);
  doc.text("MEDIANA", 66, currentY + 5.5);
  doc.text("SUFFICIENZE (>= 6)", 108, currentY + 5.5);
  doc.text("SEGNALAZIONI", 160, currentY + 5.5);

  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(avgFormatted), 18, currentY + 13);
  doc.text(sanitizePdfText(medFormatted), 66, currentY + 13);
  doc.text(sanitizePdfText(passText), 108, currentY + 13);
  doc.text(String(summary.totalViolations), 160, currentY + 13);
  currentY += 23;

  // Grade distribution summary
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Distribuzione per Fasce di Voto:", 14, currentY);
  currentY += 5;
  doc.setFont("Helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const bandLine = summary.distribution.buckets
    .map((b) => `${b.shortLabel}: ${b.count} (${b.percent}%)`)
    .join("   |   ");
  const wrappedBand: string[] = doc.splitTextToSize(sanitizePdfText(bandLine), 180);
  wrappedBand.forEach((ln) => {
    doc.text(ln, 14, currentY);
    currentY += 4.5;
  });

  if (summary.filaEquity.hasMixedFila) {
    currentY += 1;
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      sanitizePdfText(
        `Equità Fila A / Fila B: Fila A (${summary.filaEquity.filaA.count} st., media ${summary.filaEquity.filaA.averageFormatted}) vs Fila B (${summary.filaEquity.filaB.count} st., media ${summary.filaEquity.filaB.averageFormatted})${
          summary.filaEquity.gradeDelta !== null ? ` — Scarto ${summary.filaEquity.gradeDelta} pt` : ""
        }`
      ),
      14,
      currentY
    );
    currentY += 5.5;
  }

  if (summary.pacingSummary) {
    const p = summary.pacingSummary;
    const pacingParts: string[] = [
      `media ${p.avgMinutes}m`,
      `mediana ${p.medianMinutes}m`,
      `range ${p.minMinutes}-${p.maxMinutes}m (${p.measuredCount}/${p.totalCount} consegne)`,
    ];
    if (p.scheduledMinutes !== null) pacingParts.push(`prevista ${p.scheduledMinutes}m`);
    if (p.extensionMinutes > 0) pacingParts.push(`proroga +${p.extensionMinutes}m`);
    if (p.besExtraPercent !== null) pacingParts.push(`BES +${p.besExtraPercent}%`);
    currentY += 0.5;
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    const wrappedPacing: string[] = doc.splitTextToSize(
      sanitizePdfText(`Tempi e Pacing Sessione: ${pacingParts.join("  |  ")}`),
      180
    );
    wrappedPacing.forEach((ln) => {
      doc.text(ln, 14, currentY);
      currentY += 4.3;
    });
    currentY += 1.5;
  } else if (!summary.filaEquity.hasMixedFila) {
    currentY += 3;
  }

  // Table header (layout constants ensure row #1 never overlaps the dark header bar on any page)
  const {
    headerHeightMm,
    headerTextOffsetMm,
    firstRowBaselineOffsetMm,
    rowHeightMm,
    rowTopPaddingMm,
  } = CLASS_LEDGER_TABLE_LAYOUT;

  const drawTableHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(14, currentY, 182, headerHeightMm, "F");
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    const headerBaselineY = currentY + headerTextOffsetMm;
    doc.text("#", 16, headerBaselineY);
    doc.text(summary.blindMode ? "CODICE CIECO" : "STUDENTE", 23, headerBaselineY);
    doc.text("CLASSE", 76, headerBaselineY);
    doc.text("FILA", 92, headerBaselineY);
    doc.text("VOTO / QUESITI", 105, headerBaselineY);
    doc.text("AUTOV.", 140, headerBaselineY);
    doc.text("STATO", 154, headerBaselineY);
    doc.text("NOTE", 174, headerBaselineY);
    currentY += firstRowBaselineOffsetMm;
  };

  checkBreak(firstRowBaselineOffsetMm + rowHeightMm + 2);
  drawTableHeader();

  summary.rows.forEach((row, idx) => {
    if (currentY + rowHeightMm + 2 > pageHeight) {
      checkBreak(firstRowBaselineOffsetMm + rowHeightMm + 2);
      drawTableHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, currentY - rowTopPaddingMm, 182, rowHeightMm, "F");
    }
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(String(idx + 1), 16, currentY);
    doc.text(sanitizePdfText(row.studentLabel).slice(0, 26), 23, currentY);
    doc.text(sanitizePdfText(row.className).slice(0, 8), 76, currentY);
    doc.text(sanitizePdfText(row.assignedFila).slice(0, 6), 92, currentY);

    doc.setFont("Helvetica", "bold");
    doc.setTextColor(
      row.finalGrade === "N.V." || (row.numericGrade !== null && row.numericGrade < 6)
        ? 185
        : 5,
      row.finalGrade === "N.V." || (row.numericGrade !== null && row.numericGrade < 6)
        ? 28
        : 120,
      row.finalGrade === "N.V." || (row.numericGrade !== null && row.numericGrade < 6)
        ? 28
        : 95
    );
    const gradeWithQuestions = row.correctQuestionsLabel
      ? `${row.finalGrade} (${row.correctQuestionsLabel})`
      : row.finalGrade;
    doc.text(sanitizePdfText(gradeWithQuestions).slice(0, 22), 105, currentY);

    doc.setFont("Helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfText(row.selfGrade).slice(0, 7), 140, currentY);
    doc.text(sanitizePdfText(row.validatedLabel).slice(0, 10), 154, currentY);
    doc.text(sanitizePdfText(row.notes).slice(0, 13), 174, currentY);
    currentY += rowHeightMm;
  });

  // Official Teacher Signature Footer Block
  if (options?.includeSignature !== false) {
    currentY += 8;
    checkBreak(24);
    doc.setDrawColor(203, 213, 225);
    doc.line(14, currentY, 196, currentY);
    currentY += 7;
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfText(`Data: ${new Date().toLocaleDateString("it-IT")}`), 16, currentY);
    doc.text("Firma del Docente:", 124, currentY);
    doc.setDrawColor(100, 116, 139);
    doc.line(154, currentY + 0.5, 194, currentY + 0.5);
  }

  const slug = sanitizeFilenameSlug(summary.examTitle, "tabellone");
  const pinSlug = sanitizeFilenameSlug(summary.pin, "esame");
  savePdfDocument(doc, `tabellone_${slug}_pin_${pinSlug}.pdf`);
}

export interface ReviewSheetPdfInput {
  title: string;
  intro?: string;
  examTitle?: string;
  filaLabel?: string;
  recapPoints: Array<{ concept: string; explanation: string }>;
  quickExercises: Array<{ prompt: string; solution: string }>;
}

/**
 * Builds a clean A4 classroom handout PDF for the AI-generated Mini-Scheda Ripasso.
 * Supports both student worksheet mode (includeSolutions=false, with blank writing lines)
 * and teacher answer-key mode (includeSolutions=true).
 */
export function createReviewSheetPdfDoc(
  sheet: ReviewSheetPdfInput,
  jsPDFConstructor: any,
  options?: { includeSolutions?: boolean }
) {
  const includeSolutions = Boolean(options?.includeSolutions);
  const doc = new jsPDFConstructor();
  const pageHeight = 278;
  let currentY = 18;
  let pageNum = 1;

  const drawRunningHeader = () => {
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    const modeTag = includeSolutions ? "Copia Docente (con Soluzioni)" : "Scheda Alunno";
    doc.text(
      sanitizePdfText(`Scheda di Ripasso · ${sheet.title || "Recupero Mirato"} · ${modeTag}`),
      15,
      11
    );
    doc.text(`Pag. ${pageNum}`, 195, 11, { align: "right" });
    doc.setDrawColor(226, 232, 240);
    doc.line(15, 13.5, 195, 13.5);
  };

  const checkBreak = (neededHeight: number) => {
    if (currentY + neededHeight > pageHeight) {
      doc.addPage();
      pageNum += 1;
      drawRunningHeader();
      currentY = 22;
    }
  };

  // Top banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, 14, 182, 24, 2.5, 2.5, "F");
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(94, 234, 212);
  doc.text(
    sanitizePdfText(
      includeSolutions
        ? "MINI-SCHEDA DI RIPASSO — COPIA DOCENTE CON SOLUZIONI"
        : "MINI-SCHEDA DI RIPASSO MIRATO — COPIA ALUNNO"
    ),
    19,
    20.5
  );
  doc.setFontSize(13.5);
  doc.setTextColor(255, 255, 255);
  doc.text(sanitizePdfText(sheet.title || "Scheda di Ripasso").slice(0, 68), 19, 28.5);
  doc.setFont("Helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const subHeader = [
    sheet.examTitle ? `Verifica: ${sheet.examTitle}` : "",
    sheet.filaLabel || "",
    `Generata il ${new Date().toLocaleDateString("it-IT")}`,
  ]
    .filter(Boolean)
    .join("  |  ");
  doc.text(sanitizePdfText(subHeader).slice(0, 96), 19, 34.5);

  currentY = 45;

  if (!includeSolutions) {
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text("Nome e Cognome: ______________________________________   Classe: __________   Data: ___/___/_____", 15, currentY);
    currentY += 8;
  }

  if (sheet.intro) {
    doc.setFillColor(240, 253, 250);
    const introLines: string[] = doc.splitTextToSize(sanitizePdfText(sheet.intro), 172);
    const boxH = Math.max(10, introLines.length * 4.8 + 6);
    checkBreak(boxH + 4);
    doc.roundedRect(14, currentY, 182, boxH, 2, 2, "F");
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 118, 110);
    let yIntro = currentY + 5.5;
    for (const ln of introLines) {
      doc.text(ln, 19, yIntro);
      yIntro += 4.8;
    }
    currentY += boxH + 7;
  }

  if (Array.isArray(sheet.recapPoints) && sheet.recapPoints.length > 0) {
    checkBreak(16);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("1. Concetti Chiave da Consolidare", 15, currentY);
    currentY += 6;

    sheet.recapPoints.forEach((pt, idx) => {
      const conceptText = sanitizePdfText(`${idx + 1}. ${pt.concept || "Concetto"}`);
      const explLines: string[] = doc.splitTextToSize(sanitizePdfText(pt.explanation || ""), 172);
      const blockH = 7 + explLines.length * 4.6 + 4;
      checkBreak(blockH + 2);

      doc.setFillColor(248, 250, 252);
      doc.roundedRect(14, currentY, 182, blockH, 1.5, 1.5, "F");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(conceptText.slice(0, 95), 18, currentY + 5.5);

      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      let yPt = currentY + 10.5;
      for (const ln of explLines) {
        doc.text(ln, 18, yPt);
        yPt += 4.6;
      }
      currentY += blockH + 3.5;
    });
    currentY += 3;
  }

  if (Array.isArray(sheet.quickExercises) && sheet.quickExercises.length > 0) {
    checkBreak(16);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      includeSolutions
        ? "2. Esercizi Rapidi di Ripasso (con Soluzioni)"
        : "2. Esercizi Rapidi di Ripasso",
      15,
      currentY
    );
    currentY += 6.5;

    sheet.quickExercises.forEach((ex, idx) => {
      const promptLines: string[] = doc.splitTextToSize(
        sanitizePdfText(`${idx + 1}. ${ex.prompt || ""}`),
        176
      );
      const solLines: string[] = includeSolutions
        ? doc.splitTextToSize(sanitizePdfText(`Soluzione: ${ex.solution || ""}`), 172)
        : [];
      const needed = promptLines.length * 5 + (includeSolutions ? solLines.length * 4.6 + 6 : 16);
      checkBreak(needed);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const ln of promptLines) {
        doc.text(ln, 15, currentY);
        currentY += 5;
      }

      if (includeSolutions) {
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(5, 120, 95);
        for (const ln of solLines) {
          doc.text(ln, 19, currentY);
          currentY += 4.6;
        }
        currentY += 4;
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.line(18, currentY + 4, 192, currentY + 4);
        doc.line(18, currentY + 11, 192, currentY + 11);
        currentY += 16;
      }
    });
  }

  return doc;
}

export async function exportReviewSheetPdf(
  sheet: ReviewSheetPdfInput,
  options?: { includeSolutions?: boolean }
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = createReviewSheetPdfDoc(sheet, jsPDF, options);
  const slug = sanitizeFilenameSlug(sheet.title || sheet.examTitle || "scheda_ripasso", "scheda_ripasso");
  const suffix = options?.includeSolutions ? "docente_soluzioni" : "alunni";
  savePdfDocument(doc, `ripasso_${slug}_${suffix}.pdf`);
}
