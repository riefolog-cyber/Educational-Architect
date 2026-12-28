import { downloadBlobFile, evaluateMcSelection, extractFibExpected } from "../utils";

export interface ExamRubricRow {
  track: string;
  section: string;
  code: string;
  type: "Scelta multipla" | "Completamento" | "Domanda aperta" | "Riflessione";
  weight: number;
  prompt: string;
  answerOrCriteria: string;
  besNote: string;
}

function cleanSingleLine(val: unknown, maxLen = 600): string {
  return String(val ?? "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function parseWeight(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 1;
}

function resolveMcCorrectAnswerText(q: any): string {
  const opts: string[] = Array.isArray(q?.options) ? q.options.map((o: unknown) => cleanSingleLine(o, 220)) : [];
  const correctLabels: string[] = [];
  for (let i = 0; i < opts.length; i++) {
    const ev = evaluateMcSelection(q, i);
    if (ev.hasCorrectKey && ev.isCorrect) {
      const letter = i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
      correctLabels.push(`${letter}) ${opts[i]}`);
    }
  }
  const base = correctLabels.length > 0 ? correctLabels.join(" | ") : "Chiave non impostata";
  const expl = cleanSingleLine(q?.explanation, 280);
  return expl ? `${base} — Spiegazione: ${expl}` : base;
}

function buildMcRow(q: any, idx: number, prefix: string, section: string, track: string): ExamRubricRow {
  const optsCount = Array.isArray(q?.options) ? q.options.length : 0;
  return {
    track,
    section,
    code: `${prefix}${idx + 1}`,
    type: "Scelta multipla",
    weight: parseWeight(q?.weight),
    prompt: cleanSingleLine(q?.question || "Domanda", 420),
    answerOrCriteria: resolveMcCorrectAnswerText(q),
    besNote: optsCount >= 4 ? `Distrattori riducibili (${optsCount}→3)` : "",
  };
}

function buildOpenRow(
  q: any,
  idx: number,
  codePrefix: string,
  type: "Domanda aperta" | "Riflessione",
  section: string,
  track: string
): ExamRubricRow {
  const criteria = cleanSingleLine(q?.criteria, 480);
  return {
    track,
    section,
    code: `${codePrefix}${idx + 1}`,
    type,
    weight: parseWeight(q?.weight),
    prompt: cleanSingleLine(q?.question || "Quesito aperto", 420),
    answerOrCriteria: criteria || "Valutazione aperta docente (nessun criterio testuale inserito)",
    besNote: q?.shortAnswer ? "Risposta breve" : "",
  };
}

function buildFibRow(f: any, idx: number, prefix: string, section: string, track: string): ExamRubricRow {
  const expected = extractFibExpected(f);
  const masked = cleanSingleLine(String(f?.sentence || "").replace(/\[[^\]]+\]/g, "___"), 420);
  return {
    track,
    section,
    code: `${prefix}${idx + 1}`,
    type: "Completamento",
    weight: parseWeight(f?.weight),
    prompt: masked || "Completamento testo",
    answerOrCriteria: expected ? `Soluzione: ${expected}` : "Chiave non impostata",
    besNote: "",
  };
}

export function buildExamRubricRows(examData: any, trackLabel = "Traccia Unica"): ExamRubricRow[] {
  if (!examData || typeof examData !== "object") return [];
  const rows: ExamRubricRow[] = [];
  const track = cleanSingleLine(trackLabel || "Traccia Unica", 40) || "Traccia Unica";

  const rootMc: any[] = Array.isArray(examData.multipleChoice) ? examData.multipleChoice : [];
  const rootFib: any[] = Array.isArray(examData.fillInTheBlank) ? examData.fillInTheBlank : [];
  const rootOe: any[] = Array.isArray(examData.openEnded) ? examData.openEnded : [];
  const rootRq: any[] = Array.isArray(examData.reflectionQuestions) ? examData.reflectionQuestions : [];
  const sections: any[] = Array.isArray(examData.sections) ? examData.sections : [];

  if (examData.preserveOrder === true && (rootMc.length > 0 || rootOe.length > 0)) {
    const ordered = [
      ...rootMc.map((item, idx) => ({
        kind: "mc" as const,
        item,
        order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
        tie: idx,
      })),
      ...rootOe.map((item, idx) => ({
        kind: "oe" as const,
        item,
        order: Number.isFinite(Number(item?.order)) ? Number(item.order) : rootMc.length + idx,
        tie: rootMc.length + idx,
      })),
    ].sort((a, b) => a.order - b.order || a.tie - b.tie);
    ordered.forEach((entry, idx) => {
      rows.push(
        entry.kind === "mc"
          ? buildMcRow(entry.item, idx, "D", "Generale", track)
          : buildOpenRow(entry.item, idx, "D", "Domanda aperta", "Generale", track)
      );
    });
  } else {
    rootMc.forEach((q, idx) => rows.push(buildMcRow(q, idx, "D", "Generale", track)));
    rootFib.forEach((f, idx) => rows.push(buildFibRow(f, idx, "F", "Generale", track)));
    rootOe.forEach((q, idx) => rows.push(buildOpenRow(q, idx, "A", "Domanda aperta", "Generale", track)));
  }

  rootRq.forEach((q, idx) => rows.push(buildOpenRow(q, idx, "R", "Riflessione", "Generale", track)));

  sections.forEach((sec, sIdx) => {
    const secName = cleanSingleLine(sec?.title || `Sezione ${sIdx + 1}`, 80);
    const secMc: any[] = Array.isArray(sec?.multipleChoice) ? sec.multipleChoice : [];
    const secFib: any[] = Array.isArray(sec?.fillInTheBlank) ? sec.fillInTheBlank : [];
    const secOe: any[] = Array.isArray(sec?.openEnded) ? sec.openEnded : [];
    const secRq: any[] = Array.isArray(sec?.reflectionQuestions) ? sec.reflectionQuestions : [];
    const prefix = `S${sIdx + 1}.`;

    secFib.forEach((f, idx) => rows.push(buildFibRow(f, idx, `${prefix}F`, secName, track)));

    if (examData.preserveOrder === true && (secMc.length > 0 || secOe.length > 0)) {
      const orderedSec = [
        ...secMc.map((item, idx) => ({
          kind: "mc" as const,
          item,
          order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
          tie: idx,
        })),
        ...secOe.map((item, idx) => ({
          kind: "oe" as const,
          item,
          order: Number.isFinite(Number(item?.order)) ? Number(item.order) : secMc.length + idx,
          tie: secMc.length + idx,
        })),
      ].sort((a, b) => a.order - b.order || a.tie - b.tie);
      orderedSec.forEach((entry, idx) => {
        rows.push(
          entry.kind === "mc"
            ? buildMcRow(entry.item, idx, prefix, secName, track)
            : buildOpenRow(entry.item, idx, prefix, "Domanda aperta", secName, track)
        );
      });
    } else {
      secMc.forEach((q, idx) => rows.push(buildMcRow(q, idx, prefix, secName, track)));
      secOe.forEach((q, idx) => rows.push(buildOpenRow(q, idx, `${prefix}A`, "Domanda aperta", secName, track)));
    }
    secRq.forEach((q, idx) => rows.push(buildOpenRow(q, idx, `${prefix}R`, "Riflessione", secName, track)));
  });

  return rows;
}

export type RubricTrackScope = "both" | "primary" | "secondary";

export interface ExamRubricSectionSummary {
  track: string;
  section: string;
  itemCount: number;
  totalWeight: number;
  besCount: number;
}

export function resolveRubricTracks(
  examData: any,
  opts?: {
    secondaryExamData?: any;
    primaryTrackLabel?: string;
    secondaryTrackLabel?: string;
    scope?: RubricTrackScope;
  }
): {
  tracks: Array<{ examData: any; trackLabel: string }>;
  scopeLabel: string;
  filenameSuffix: string;
} {
  const hasSecondary = Boolean(
    opts?.secondaryExamData &&
      typeof opts.secondaryExamData === "object" &&
      !Array.isArray(opts.secondaryExamData)
  );
  const primaryLabel = cleanSingleLine(opts?.primaryTrackLabel || "Fila A", 40) || "Fila A";
  const secondaryLabel = cleanSingleLine(opts?.secondaryTrackLabel || "Fila B", 40) || "Fila B";
  const scope: RubricTrackScope = hasSecondary ? opts?.scope || "both" : "primary";

  if (!hasSecondary) {
    return {
      tracks: examData ? [{ examData, trackLabel: "Traccia Unica" }] : [],
      scopeLabel: "Traccia Unica",
      filenameSuffix: "",
    };
  }
  if (scope === "primary") {
    return {
      tracks: examData ? [{ examData, trackLabel: primaryLabel }] : [],
      scopeLabel: `Solo ${primaryLabel}`,
      filenameSuffix: `_${slugifyRubricFilename(primaryLabel)}`,
    };
  }
  if (scope === "secondary") {
    return {
      tracks: [{ examData: opts!.secondaryExamData, trackLabel: secondaryLabel }],
      scopeLabel: `Solo ${secondaryLabel}`,
      filenameSuffix: `_${slugifyRubricFilename(secondaryLabel)}`,
    };
  }
  return {
    tracks: [
      ...(examData ? [{ examData, trackLabel: primaryLabel }] : []),
      { examData: opts!.secondaryExamData, trackLabel: secondaryLabel },
    ],
    scopeLabel: `${primaryLabel} + ${secondaryLabel}`,
    filenameSuffix: "_completo",
  };
}

export function buildExamRubricSectionSummaries(rows: ExamRubricRow[]): ExamRubricSectionSummary[] {
  const map = new Map<string, ExamRubricSectionSummary>();
  for (const row of rows) {
    const key = `${row.track}\u0000${row.section}`;
    const existing = map.get(key);
    if (existing) {
      existing.itemCount += 1;
      existing.totalWeight = Math.round((existing.totalWeight + row.weight) * 100) / 100;
      if (row.besNote) existing.besCount += 1;
    } else {
      map.set(key, {
        track: row.track,
        section: row.section,
        itemCount: 1,
        totalWeight: Math.round(row.weight * 100) / 100,
        besCount: row.besNote ? 1 : 0,
      });
    }
  }
  return Array.from(map.values());
}

function escapeCsvCell(value: unknown): string {
  let s = String(value ?? "").replace(/\r?\n/g, " ").trim();
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function buildExamRubricCsv(
  tracks: Array<{ examData: any; trackLabel?: string }>,
  examTitle: string,
  opts?: { includeSectionSummary?: boolean }
): string {
  const allRows = tracks.flatMap((t) => buildExamRubricRows(t.examData, t.trackLabel || "Traccia Unica"));
  const headers = [
    "Verifica",
    "Traccia",
    "Sezione",
    "Codice",
    "Tipologia",
    "Peso",
    "Quesito",
    "Soluzione / Criteri Docente",
    "Note BES/DSA",
  ];
  const titleClean = cleanSingleLine(examTitle || "Verifica", 120);
  const lines = [
    headers.map(escapeCsvCell).join(";"),
    ...allRows.map((row) =>
      [
        titleClean,
        row.track,
        row.section,
        row.code,
        row.type,
        String(row.weight).replace(".", ","),
        row.prompt,
        row.answerOrCriteria,
        row.besNote,
      ]
        .map(escapeCsvCell)
        .join(";")
    ),
  ];

  if (opts?.includeSectionSummary !== false && allRows.length > 0) {
    const summaries = buildExamRubricSectionSummaries(allRows);
    const grandTotalWeight = Math.round(allRows.reduce((acc, r) => acc + r.weight, 0) * 100) / 100;
    const grandBes = allRows.filter((r) => Boolean(r.besNote)).length;
    lines.push("");
    lines.push(
      ["RIEPILOGO PESI PER SEZIONE", "Traccia", "Sezione", "Quesiti", "Peso Totale", "Adattamenti BES"]
        .map(escapeCsvCell)
        .join(";")
    );
    for (const s of summaries) {
      lines.push(
        [
          titleClean,
          s.track,
          s.section,
          String(s.itemCount),
          String(s.totalWeight).replace(".", ","),
          String(s.besCount),
        ]
          .map(escapeCsvCell)
          .join(";")
      );
    }
    lines.push(
      [
        "TOTALE GENERALE",
        "",
        `${summaries.length} ${summaries.length === 1 ? "sezione" : "sezioni"}`,
        String(allRows.length),
        String(grandTotalWeight).replace(".", ","),
        String(grandBes),
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function slugifyRubricFilename(title: string): string {
  return (
    String(title || "verifica")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "verifica"
  );
}

export function downloadExamRubricCsv(
  tracks: Array<{ examData: any; trackLabel?: string }>,
  examTitle: string,
  opts?: { filenameSuffix?: string }
): void {
  const csv = buildExamRubricCsv(tracks, examTitle);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const slug = slugifyRubricFilename(examTitle);
  const suffix = opts?.filenameSuffix || "";
  downloadBlobFile(blob, `griglia_correzione_${slug}${suffix}.csv`, "text/csv;charset=utf-8");
}

function pdfSafeText(raw: string): string {
  return String(raw || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

export async function exportExamRubricPdf(
  tracks: Array<{ examData: any; trackLabel?: string }>,
  examTitle: string,
  opts?: { scopeLabel?: string; filenameSuffix?: string }
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const allRows = tracks.flatMap((t) => buildExamRubricRows(t.examData, t.trackLabel || "Traccia Unica"));
  const sectionSummaries = buildExamRubricSectionSummaries(allRows);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const usableWidth = pageWidth - margin * 2;

  const colWidths = [22, 18, 28, 12, 92, usableWidth - 172];
  const colStarts = colWidths.reduce<number[]>((acc, w, idx) => {
    acc.push(idx === 0 ? margin : acc[idx - 1] + colWidths[idx - 1]);
    return acc;
  }, []);
  const colHeaders = ["Traccia", "Codice", "Tipologia", "Peso", "Quesito", "Soluzione / Criteri Docente"];

  const totalWeight = Math.round(allRows.reduce((acc, r) => acc + r.weight, 0) * 100) / 100;
  const besItems = allRows.filter((r) => Boolean(r.besNote)).length;
  const safeTitle = pdfSafeText(cleanSingleLine(examTitle || "Verifica", 110));
  const scopeTag = opts?.scopeLabel ? `  |  Ambito: ${opts.scopeLabel}` : "";
  const dateLabel = new Date().toLocaleDateString("it-IT");

  let y = margin;

  const drawHeader = (isFirstPage: boolean) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(margin, y, usableWidth, isFirstPage ? 19 : 11, "FD");

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("RISERVATO DOCENTE - GRIGLIA DI CORREZIONE E RUBRICA DI VALUTAZIONE", margin + 3, y + 5.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(dateLabel, pageWidth - margin - 3, y + 5.2, { align: "right" });

    if (isFirstPage) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text(safeTitle, margin + 3, y + 11.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text(
        pdfSafeText(
          `Quesiti: ${allRows.length}  |  Peso totale: ${totalWeight.toFixed(1).replace(/\.0$/, "")}  |  Adattamenti BES: ${besItems}${scopeTag}  |  Non distribuire agli studenti`
        ),
        margin + 3,
        y + 16.5
      );
      y += 22;
    } else {
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text(safeTitle, margin + 3, y + 9.2);
      y += 14;
    }

    // Table header row
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, usableWidth, 7, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    colHeaders.forEach((h, i) => {
      doc.text(h, colStarts[i] + 1.8, y + 4.8);
    });
    y += 7;
  };

  drawHeader(true);

  allRows.forEach((row, idx) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);

    const promptLines = doc.splitTextToSize(pdfSafeText(row.prompt), colWidths[4] - 3.6);
    const answerWithBes = row.besNote
      ? `${row.answerOrCriteria} [BES: ${row.besNote}]`
      : row.answerOrCriteria;
    const answerLines = doc.splitTextToSize(pdfSafeText(answerWithBes), colWidths[5] - 3.6);
    const maxLines = Math.max(1, promptLines.length, answerLines.length);
    const rowHeight = Math.max(6.8, maxLines * 3.8 + 2.6);

    if (y + rowHeight > pageHeight - 14) {
      doc.addPage();
      y = margin;
      drawHeader(false);
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, usableWidth, rowHeight, "F");
    }
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(margin, y, usableWidth, rowHeight, "S");

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.text(pdfSafeText(row.track).slice(0, 14), colStarts[0] + 1.8, y + 4.5);
    doc.text(pdfSafeText(row.code).slice(0, 10), colStarts[1] + 1.8, y + 4.5);

    doc.setFont("helvetica", "normal");
    doc.text(pdfSafeText(row.type), colStarts[2] + 1.8, y + 4.5);
    doc.text(String(row.weight), colStarts[3] + 1.8, y + 4.5);
    doc.text(promptLines, colStarts[4] + 1.8, y + 4.3);

    doc.setFont("helvetica", "bold");
    doc.text(answerLines, colStarts[5] + 1.8, y + 4.3);

    y += rowHeight;
  });

  // Compact Section Weight Summary table at end of PDF
  if (sectionSummaries.length > 0) {
    const neededHeight = 14 + sectionSummaries.length * 6.2 + 6.5;
    if (y + neededHeight > pageHeight - 14) {
      doc.addPage();
      y = margin;
    } else {
      y += 6;
    }

    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, usableWidth, 6.8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("RIEPILOGO PESI PER SEZIONE", margin + 2, y + 4.6);
    y += 6.8;

    const sumCols = [34, usableWidth - 110, 24, 26, 26];
    const sumStarts = sumCols.reduce<number[]>((acc, w, i) => {
      acc.push(i === 0 ? margin : acc[i - 1] + sumCols[i - 1]);
      return acc;
    }, []);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, usableWidth, 6, "F");
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    ["Traccia", "Sezione", "Quesiti", "Peso Totale", "BES/DSA"].forEach((h, i) => {
      doc.text(h, sumStarts[i] + 2, y + 4.2);
    });
    y += 6;

    sectionSummaries.forEach((s, idx) => {
      if (y + 6 > pageHeight - 12) {
        doc.addPage();
        y = margin;
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, usableWidth, 5.8, "F");
      }
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(margin, y, usableWidth, 5.8, "S");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafeText(s.track).slice(0, 20), sumStarts[0] + 2, y + 4);
      doc.text(pdfSafeText(s.section).slice(0, 90), sumStarts[1] + 2, y + 4);
      doc.text(String(s.itemCount), sumStarts[2] + 2, y + 4);
      doc.setFont("helvetica", "bold");
      doc.text(String(s.totalWeight), sumStarts[3] + 2, y + 4);
      doc.setFont("helvetica", "normal");
      doc.text(String(s.besCount), sumStarts[4] + 2, y + 4);
      y += 5.8;
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Educational Architect - Copia Docente Riservata - Pagina ${p}/${pageCount}`,
      pageWidth - margin,
      pageHeight - 6,
      { align: "right" }
    );
  }

  const slug = slugifyRubricFilename(examTitle);
  const suffix = opts?.filenameSuffix || "";
  doc.save(`griglia_correzione_${slug}${suffix}.pdf`);
}
