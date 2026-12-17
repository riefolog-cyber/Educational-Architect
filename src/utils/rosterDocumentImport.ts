import JSZip from "jszip";

const MAX_ROSTER_DOC_BYTES = 5 * 1024 * 1024; // 5 MB local browser limit
const MAX_ROSTER_TEXT_BYTES = 512 * 1024; // 512 KB for plain text / CSV
const MAX_UNCOMPRESSED_XML_CHARS = 15 * 1024 * 1024; // 15M chars / bytes guard against oversized ZIP XML entries
const MAX_HEADER_XML_BYTES = 512 * 1024;
const MAX_DOCX_HEADER_FILES = 12;
export const MAX_ZIP_ENTRIES = 500;

function getZipEntryDeclaredUncompressedSize(entry: JSZip.JSZipObject): number {
  const raw = (entry as unknown as { _data?: { uncompressedSize?: number } })?._data?.uncompressedSize;
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : 0;
}

interface JsZipStreamHelper {
  on(event: "data", cb: (chunk: Uint8Array) => void): JsZipStreamHelper;
  on(event: "error", cb: (err: unknown) => void): JsZipStreamHelper;
  on(event: "end", cb: () => void): JsZipStreamHelper;
  pause(): JsZipStreamHelper;
  resume(): JsZipStreamHelper;
}

/**
 * Streams decompressed bytes from a JSZip entry with a hard byte budget so ZIP bombs
 * with spoofed central-directory `uncompressedSize` headers are aborted before allocating RAM.
 */
export function readBoundedZipEntryAsUtf8(
  entry: JSZip.JSZipObject,
  maxBytes: number,
  overflowMessage: string
): Promise<string> {
  if (getZipEntryDeclaredUncompressedSize(entry) > maxBytes) {
    return Promise.reject(new Error(overflowMessage));
  }
  const internalStreamFn = (
    entry as unknown as { internalStream?: (type: "uint8array") => JsZipStreamHelper }
  ).internalStream;
  if (typeof internalStreamFn !== "function") {
    return entry.async("uint8array").then((rawBytes) => {
      if (rawBytes.byteLength > maxBytes) {
        throw new Error(overflowMessage);
      }
      const decoded = new TextDecoder("utf-8", { fatal: false }).decode(rawBytes);
      if (decoded.length > maxBytes) {
        throw new Error(overflowMessage);
      }
      return decoded;
    });
  }
  return new Promise<string>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let settled = false;

    const stream = internalStreamFn.call(entry, "uint8array");
    stream
      .on("data", (chunk: Uint8Array) => {
        if (settled) return;
        const view = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk as ArrayBufferLike);
        totalBytes += view.byteLength;
        if (totalBytes > maxBytes) {
          settled = true;
          chunks.length = 0;
          try {
            stream.pause();
          } catch {}
          reject(new Error(overflowMessage));
          return;
        }
        chunks.push(view);
      })
      .on("error", (err: unknown) => {
        if (settled) return;
        settled = true;
        chunks.length = 0;
        reject(err instanceof Error ? err : new Error(String(err || "Errore decompressione ZIP.")));
      })
      .on("end", () => {
        if (settled) return;
        settled = true;
        try {
          const combined = new Uint8Array(totalBytes);
          let offset = 0;
          for (const c of chunks) {
            combined.set(c, offset);
            offset += c.byteLength;
          }
          chunks.length = 0;
          const decoded = new TextDecoder("utf-8", { fatal: false }).decode(combined);
          if (decoded.length > maxBytes) {
            reject(new Error(overflowMessage));
            return;
          }
          resolve(decoded);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err || "Errore decodifica XML.")));
        }
      })
      .resume();
  });
}

export type RosterFileFormat = "docx" | "doc-binary" | "doc-html" | "doc-rtf" | "odt" | "text";

export interface ExtractedRosterDocument {
  text: string;
  headerText?: string;
  format: RosterFileFormat;
}

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  agrave: "à",
  egrave: "è",
  eacute: "é",
  igrave: "ì",
  ograve: "ò",
  ugrave: "ù",
  Agrave: "À",
  Egrave: "È",
  Eacute: "É",
  Igrave: "Ì",
  Ograve: "Ò",
  Ugrave: "Ù",
  ordf: "ª",
  ordm: "º",
  deg: "°",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
};

function decodeXmlAndHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    return HTML_ENTITY_MAP[entity] ?? full;
  });
}

function extractParagraphTextFromDocxFragment(fragment: string): string {
  // Replace explicit tabs and line breaks inside a paragraph, and strip self-closing <w:t/>
  const normalized = fragment
    .replace(/<w:t\b[^>]*\/>/gi, "")
    .replace(/<w:tab(?:\s[^>]*)?\/>/gi, "\t")
    .replace(/<w:(?:br|cr)(?:\s[^>]*)?\/>/gi, "\n");

  const chunks: string[] = [];
  const tokenRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|\t|\n/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match[0] === "\t" || match[0] === "\n") {
      chunks.push(match[0]);
    } else if (match[1] !== undefined) {
      chunks.push(decodeXmlAndHtmlEntities(match[1]));
    }
  }
  return chunks.join("");
}

/**
 * Pure XML text extractor for OOXML Word documents (`word/document.xml`).
 * Preserves tables as tab-separated rows (single-column tables emit each paragraph
 * on its own line) and standalone paragraphs as newline-separated lines.
 */
export function extractTextFromDocxXml(xml: string): string {
  const src = String(xml || "");
  if (!src) return "";

  // Strip drawings / fallback / deleted tracked changes and self-closing empty tags
  // (e.g. <w:p/> between headings and tables would otherwise swallow subsequent tables!)
  const cleaned = src
    .replace(/<mc:Fallback[\s\S]*?<\/mc:Fallback>/gi, "")
    .replace(/<w:del[\s\S]*?<\/w:del>/gi, "")
    .replace(/<w:(?:p|tr|tc|tbl|t)\b[^>]*\/>/gi, "");

  const lines: string[] = [];

  // Process top-level tables and paragraphs in document order
  const blockRegex = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = blockRegex.exec(cleaned)) !== null) {
    const block = blockMatch[0];
    if (/^<w:tbl\b/i.test(block)) {
      const rowRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/gi;
      let rowMatch: RegExpExecArray | null;
      while ((rowMatch = rowRegex.exec(block)) !== null) {
        const rowBody = rowMatch[1];
        const cellParagraphsList: string[][] = [];
        const cellRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/gi;
        let cellMatch: RegExpExecArray | null;
        while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
          const cellBody = cellMatch[1];
          const pTexts: string[] = [];
          const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
          let pMatch: RegExpExecArray | null;
          while ((pMatch = pRegex.exec(cellBody)) !== null) {
            const rawP = extractParagraphTextFromDocxFragment(pMatch[1]);
            for (const subLine of rawP.split(/\r?\n/)) {
              const trimmed = subLine.replace(/\u00A0/g, " ").trim();
              if (trimmed) pTexts.push(trimmed);
            }
          }
          cellParagraphsList.push(pTexts);
        }

        if (cellParagraphsList.length === 1) {
          // Single-column layout box: emit each paragraph as its own line
          for (const line of cellParagraphsList[0]) {
            lines.push(line);
          }
        } else if (cellParagraphsList.length > 1) {
          const cellValues = cellParagraphsList.map((ps) => ps.join(" ").trim());
          if (cellValues.some(Boolean)) {
            lines.push(cellValues.join("\t"));
          }
        }
      }
    } else {
      const rawP = extractParagraphTextFromDocxFragment(block);
      for (const subLine of rawP.split(/\r?\n/)) {
        const trimmed = subLine.replace(/\u00A0/g, " ").trim();
        if (trimmed) lines.push(trimmed);
      }
    }
  }

  return lines.join("\n");
}

/**
 * Pure XML text extractor for OpenDocument Text (`content.xml` inside `.odt`).
 */
export function extractTextFromOdtXml(xml: string): string {
  const src = String(xml || "");
  if (!src) return "";

  const lines: string[] = [];
  const blockRegex =
    /<table:table-row\b[^>]*>[\s\S]*?<\/table:table-row>|<text:(?:p|h)\b[^>]*>[\s\S]*?<\/text:(?:p|h)>/gi;

  const stripTextTags = (frag: string): string =>
    decodeXmlAndHtmlEntities(
      frag
        .replace(/<text:tab\s*\/>/gi, "\t")
        .replace(/<text:line-break\s*\/>/gi, "\n")
        .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/gi, (_m, n) => " ".repeat(Math.min(Number(n) || 1, 8)))
        .replace(/<[^>]+>/g, "")
    );

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(src)) !== null) {
    const block = match[0];
    if (/^<table:table-row\b/i.test(block)) {
      const cells: string[][] = [];
      const cellRegex = /<table:table-cell\b[^>]*>([\s\S]*?)<\/table:table-cell>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRegex.exec(block)) !== null) {
        const ps: string[] = [];
        const pRegex = /<text:(?:p|h)\b[^>]*>([\s\S]*?)<\/text:(?:p|h)>/gi;
        let pm: RegExpExecArray | null;
        while ((pm = pRegex.exec(cm[1])) !== null) {
          for (const sub of stripTextTags(pm[1]).split(/\r?\n/)) {
            const t = sub.replace(/\u00A0/g, " ").trim();
            if (t) ps.push(t);
          }
        }
        cells.push(ps);
      }
      if (cells.length === 1) {
        lines.push(...cells[0]);
      } else if (cells.length > 1) {
        const vals = cells.map((c) => c.join(" ").trim());
        if (vals.some(Boolean)) lines.push(vals.join("\t"));
      }
    } else {
      for (const sub of stripTextTags(block).split(/\r?\n/)) {
        const t = sub.replace(/\u00A0/g, " ").trim();
        if (t) lines.push(t);
      }
    }
  }
  return lines.join("\n");
}

/**
 * Extracts structured lines from HTML documents saved as `.doc` (commonly exported by
 * Italian electronic registers like Argo, ClasseViva, and Axios).
 */
export function extractTextFromHtmlDoc(html: string): string {
  const cleaned = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(?:script|style|head|title|noscript)\b[^>]*>[\s\S]*?<\/(?:script|style|head|title|noscript)>/gi, "");

  // Convert table rows into tab-separated lines first
  const withTables = cleaned.replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, (_m, rowBody: string) => {
    const cells: string[] = [];
    const cellRegex = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(rowBody)) !== null) {
      const cellText = decodeXmlAndHtmlEntities(
        cm[1]
          .replace(/<br\s*\/?>/gi, " ")
          .replace(/<[^>]+>/g, " ")
      )
        .replace(/\u00A0/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      cells.push(cellText);
    }
    if (cells.length === 0) return "\n";
    if (cells.length === 1) return `\n${cells[0]}\n`;
    return `\n${cells.join("\t")}\n`;
  });

  const plain = decodeXmlAndHtmlEntities(
    withTables
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|h[1-6]|li|section|article|header|footer|table|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  );

  return plain
    .split(/\r?\n/)
    .map((line) => line.replace(/\u00A0/g, " ").replace(/[ \f\v]+/g, " ").replace(/^[ ]+|[ ]+$/g, ""))
    .filter((line) => line.trim().length > 0)
    .join("\n");
}

function decodeCp1252Byte(byte: number): string {
  const CP1252_EXTRA: Record<number, string> = {
    0x80: "€",
    0x82: "‚",
    0x83: "ƒ",
    0x84: "„",
    0x85: "…",
    0x86: "†",
    0x87: "‡",
    0x88: "ˆ",
    0x89: "‰",
    0x8a: "Š",
    0x8b: "‹",
    0x8c: "Œ",
    0x8e: "Ž",
    0x91: "‘",
    0x92: "’",
    0x93: "“",
    0x94: "”",
    0x95: "•",
    0x96: "–",
    0x97: "—",
    0x98: "˜",
    0x99: "™",
    0x9a: "š",
    0x9b: "›",
    0x9c: "œ",
    0x9e: "ž",
    0x9f: "Ÿ",
  };
  if (byte >= 0x80 && byte <= 0x9f && CP1252_EXTRA[byte]) {
    return CP1252_EXTRA[byte];
  }
  return String.fromCharCode(byte);
}

const RTF_SKIP_DESTINATIONS = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "info",
  "pict",
  "object",
  "header",
  "footer",
  "headerl",
  "headerr",
  "footerl",
  "footerr",
  "listtable",
  "listoverridetable",
  "revtbl",
  "rsidtbl",
  "mmathPr",
  "themedata",
  "colorschememapping",
  "latentstyles",
  "datastore",
  "xmlnstbl",
  "fldinst",
]);
const MAX_RTF_STACK_DEPTH = 256;

/**
 * Extracts text from RTF documents (often saved with `.doc` extension by Word or school portals).
 */
export function extractTextFromRtf(rtf: string): string {
  const src = String(rtf || "");
  if (!src) return "";

  const out: string[] = [];
  const stack: Array<{ uc: number; skip: boolean }> = [{ uc: 1, skip: false }];
  const controlWordRe = /\\([a-zA-Z]+)(-?\d+)? ?/y;
  let overflowDepth = 0;
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    const state = stack[stack.length - 1];

    if (ch === "{") {
      if (stack.length < MAX_RTF_STACK_DEPTH) {
        stack.push({ uc: state.uc, skip: state.skip });
      } else {
        overflowDepth += 1;
      }
      i += 1;
      continue;
    }
    if (ch === "}") {
      if (overflowDepth > 0) {
        overflowDepth -= 1;
      } else if (stack.length > 1) {
        stack.pop();
      }
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i += 1;
      continue;
    }
    if (ch === "\\") {
      const next = src[i + 1];
      if (next === undefined) break;

      if (next === "\\" || next === "{" || next === "}") {
        if (!state.skip) out.push(next);
        i += 2;
        continue;
      }
      if (next === "~") {
        if (!state.skip) out.push(" ");
        i += 2;
        continue;
      }
      if (next === "-" || next === "_") {
        if (!state.skip) out.push(next === "_" ? "-" : "");
        i += 2;
        continue;
      }
      if (next === "\r" || next === "\n") {
        if (!state.skip) out.push("\n");
        i += 2;
        continue;
      }
      if (next === "*") {
        // Ignorable destination group (e.g. {\*\generator ...})
        state.skip = true;
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = src.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          if (!state.skip) out.push(decodeCp1252Byte(Number.parseInt(hex, 16)));
          i += 4;
          continue;
        }
      }

      // Parse control word in O(1) without slicing the remaining document
      controlWordRe.lastIndex = i;
      const cwMatch = controlWordRe.exec(src);
      if (cwMatch) {
        const word = cwMatch[1];
        const param = cwMatch[2] !== undefined ? Number.parseInt(cwMatch[2], 10) : null;
        i += cwMatch[0].length;

        if (RTF_SKIP_DESTINATIONS.has(word)) {
          state.skip = true;
          continue;
        }
        if (word === "uc" && param !== null && Number.isFinite(param)) {
          state.uc = Math.max(0, param);
          continue;
        }
        if (state.skip) continue;

        if (word === "par" || word === "line" || word === "row") {
          out.push("\n");
        } else if (word === "tab" || word === "cell") {
          out.push("\t");
        } else if (word === "u" && param !== null && Number.isFinite(param)) {
          const code = param < 0 ? param + 65536 : param;
          out.push(String.fromCharCode(code));
          // Skip uc fallback characters
          let skipped = 0;
          while (skipped < state.uc && i < src.length) {
            if (src[i] === "\\" && src[i + 1] === "'") {
              i += 4;
            } else if (src[i] === "{" || src[i] === "}") {
              break;
            } else {
              i += 1;
            }
            skipped += 1;
          }
        }
        continue;
      }

      i += 2;
      continue;
    }

    if (!state.skip) {
      out.push(ch);
    }
    i += 1;
  }

  return out
    .join("")
    .split(/\r?\n/)
    .map((line) =>
      line
        .split("\t")
        .map((c) => c.replace(/\u00A0/g, " ").trim())
        .join("\t")
        .replace(/\t+$/, "")
    )
    .filter((line) => line.trim().length > 0)
    .join("\n");
}

// --- Legacy Binary Word 97-2003 (.doc) OLE2 Compound File + FIB/CLX Reader ---

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function cleanWordBinaryText(raw: string): string {
  // Strip Word field codes: \x13 <field instruction, e.g. HYPERLINK "mailto:..."> \x14 <display text> \x15
  let out = "";
  let fieldDepth = 0;
  let inInstruction = false;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code === 0x13) {
      fieldDepth += 1;
      inInstruction = true;
      continue;
    }
    if (code === 0x14) {
      if (fieldDepth > 0) inInstruction = false;
      continue;
    }
    if (code === 0x15) {
      if (fieldDepth > 0) fieldDepth -= 1;
      if (fieldDepth === 0) inInstruction = false;
      continue;
    }
    if (inInstruction) continue;

    if (code === 0x07) {
      // In Word binary tables, \x07 ends a cell and \x07\x07 ends a row
      if (raw.charCodeAt(i + 1) === 0x07) {
        out += "\n";
        i += 1;
      } else {
        out += "\t";
      }
      continue;
    }
    if (code === 0x0d || code === 0x0b || code === 0x0c) {
      out += "\n";
      continue;
    }
    if (code === 0x09) {
      out += "\t";
      continue;
    }
    if (code === 0x00a0) {
      out += " ";
      continue;
    }
    if (code >= 0x20) {
      out += raw[i];
    }
  }

  return out
    .split(/\r?\n/)
    .map((line) =>
      line
        .split("\t")
        .map((c) => c.trim())
        .join("\t")
        .replace(/\t+$/, "")
    )
    .filter((line) => line.trim().length > 0)
    .join("\n");
}

function readOle2StreamMap(bytes: Uint8Array): Map<string, Uint8Array> | null {
  if (bytes.length < 512) return null;
  // Check OLE2 magic D0 CF 11 E0 A1 B1 1A E1
  const magic = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== magic[i]) return null;
  }

  const sectorShift = readUint16LE(bytes, 0x1e);
  const miniSectorShift = readUint16LE(bytes, 0x20);
  if (sectorShift < 9 || sectorShift > 12 || miniSectorShift < 4 || miniSectorShift > 9) {
    return null;
  }
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  const numFatSectors = readUint32LE(bytes, 0x2c);
  const firstDirSector = readUint32LE(bytes, 0x30);
  const miniStreamCutoff = readUint32LE(bytes, 0x38);
  const firstMiniFatSector = readUint32LE(bytes, 0x3c);
  const numMiniFatSectors = readUint32LE(bytes, 0x40);
  const firstDifatSector = readUint32LE(bytes, 0x44);
  const numDifatSectors = readUint32LE(bytes, 0x48);

  const ENDOFCHAIN = 0xfffffffe;
  const FREESECT = 0xffffffff;

  const sectorOffset = (secId: number) => (secId + 1) * sectorSize;
  const maxFileSectors = Math.max(1, Math.ceil(bytes.length / sectorSize));
  const safeNumFatSectors = Math.min(numFatSectors, maxFileSectors);

  // Collect DIFAT sector IDs pointing to FAT sectors
  const fatSectorIds: number[] = [];
  for (let i = 0; i < 109 && fatSectorIds.length < safeNumFatSectors; i++) {
    const sid = readUint32LE(bytes, 0x4c + i * 4);
    if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectorIds.push(sid);
  }
  let difatSec = firstDifatSector;
  let difatGuard = 0;
  const visitedDifat = new Set<number>();
  const maxDifatHops = Math.min(numDifatSectors + 2, maxFileSectors);
  const entriesPerSector = sectorSize / 4;
  while (
    difatSec !== ENDOFCHAIN &&
    difatSec !== FREESECT &&
    !visitedDifat.has(difatSec) &&
    fatSectorIds.length < safeNumFatSectors &&
    difatGuard < maxDifatHops
  ) {
    visitedDifat.add(difatSec);
    const off = sectorOffset(difatSec);
    if (off + sectorSize > bytes.length) break;
    for (let i = 0; i < entriesPerSector - 1 && fatSectorIds.length < safeNumFatSectors; i++) {
      const sid = readUint32LE(bytes, off + i * 4);
      if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectorIds.push(sid);
    }
    difatSec = readUint32LE(bytes, off + (entriesPerSector - 1) * 4);
    difatGuard += 1;
  }

  // Build FAT table
  const fat: number[] = [];
  for (const sid of fatSectorIds) {
    const off = sectorOffset(sid);
    if (off + sectorSize > bytes.length) continue;
    for (let i = 0; i < entriesPerSector; i++) {
      fat.push(readUint32LE(bytes, off + i * 4));
    }
  }

  const readRegularChain = (startSec: number, expectedSize?: number): Uint8Array => {
    const maxAllowed =
      expectedSize !== undefined
        ? Math.min(Math.max(0, expectedSize), MAX_ROSTER_DOC_BYTES)
        : MAX_ROSTER_DOC_BYTES;
    const chunks: Uint8Array[] = [];
    const visited = new Set<number>();
    let sec = startSec;
    let total = 0;
    while (sec !== ENDOFCHAIN && sec !== FREESECT && !visited.has(sec) && sec < fat.length) {
      visited.add(sec);
      const off = sectorOffset(sec);
      if (off >= bytes.length) break;
      const end = Math.min(off + sectorSize, bytes.length);
      chunks.push(bytes.subarray(off, end));
      total += end - off;
      if (total >= maxAllowed) break;
      sec = fat[sec];
    }
    const finalSize = Math.min(maxAllowed, total);
    const out = new Uint8Array(finalSize);
    let pos = 0;
    for (const c of chunks) {
      const take = Math.min(c.length, finalSize - pos);
      if (take <= 0) break;
      out.set(c.subarray(0, take), pos);
      pos += take;
    }
    return out;
  };

  // Read directory stream
  const dirBytes = readRegularChain(firstDirSector);
  if (dirBytes.length < 128) return null;

  interface DirEntry {
    name: string;
    type: number;
    startSec: number;
    size: number;
  }

  const entries: DirEntry[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = readUint16LE(dirBytes, off + 0x40);
    const type = dirBytes[off + 0x42];
    if (type === 0 || nameLen < 2 || nameLen > 64) continue;
    let name = "";
    for (let j = 0; j < nameLen - 2; j += 2) {
      name += String.fromCharCode(readUint16LE(dirBytes, off + j));
    }
    entries.push({
      name,
      type,
      startSec: readUint32LE(dirBytes, off + 0x74),
      size: readUint32LE(dirBytes, off + 0x78),
    });
  }

  const root = entries.find((e) => e.type === 5);
  const miniStream =
    root && root.startSec !== ENDOFCHAIN && root.size > 0
      ? readRegularChain(root.startSec, root.size)
      : new Uint8Array(0);

  const miniFat: number[] = [];
  if (firstMiniFatSector !== ENDOFCHAIN && firstMiniFatSector !== FREESECT) {
    const miniFatBytes =
      numMiniFatSectors > 0
        ? readRegularChain(firstMiniFatSector, numMiniFatSectors * sectorSize)
        : readRegularChain(firstMiniFatSector);
    for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) {
      miniFat.push(readUint32LE(miniFatBytes, i));
    }
  }

  const readMiniChain = (startSec: number, expectedSize: number): Uint8Array => {
    const safeExpected = Math.min(Math.max(0, expectedSize), miniStream.length, MAX_ROSTER_DOC_BYTES);
    const out = new Uint8Array(safeExpected);
    const visited = new Set<number>();
    let sec = startSec;
    let pos = 0;
    while (sec !== ENDOFCHAIN && sec !== FREESECT && !visited.has(sec) && pos < safeExpected) {
      visited.add(sec);
      const off = sec * miniSectorSize;
      if (off >= miniStream.length) break;
      const take = Math.min(miniSectorSize, miniStream.length - off, safeExpected - pos);
      out.set(miniStream.subarray(off, off + take), pos);
      pos += take;
      sec = sec < miniFat.length ? miniFat[sec] : ENDOFCHAIN;
    }
    return pos < safeExpected ? out.subarray(0, pos) : out;
  };

  const map = new Map<string, Uint8Array>();
  for (const e of entries) {
    if (e.type !== 2) continue;
    if (e.name !== "WordDocument" && e.name !== "1Table" && e.name !== "0Table") continue;
    const data =
      e.size < miniStreamCutoff && miniStream.length > 0 && miniFat.length > 0
        ? readMiniChain(e.startSec, e.size)
        : readRegularChain(e.startSec, e.size);
    map.set(e.name, data);
  }
  return map;
}

/**
 * Extracts text from a legacy binary Word 97-2003 `.doc` (OLE2 Compound File)
 * using the FIB + CLX piece table. Throws a descriptive error if password-protected.
 */
export function extractTextFromLegacyBinaryDoc(bytes: Uint8Array): string {
  const streams = readOle2StreamMap(bytes);
  if (!streams) {
    throw new Error(
      "Formato .doc binario non riconosciuto. Apri il file in Word/LibreOffice e salvalo come .docx oppure .txt."
    );
  }

  const wordDoc = streams.get("WordDocument");
  if (!wordDoc || wordDoc.length < 0x1aa) {
    throw new Error(
      "Il file .doc non contiene un documento Word 97-2003 leggibile. Salvalo come .docx oppure CSV/TXT."
    );
  }

  const wIdent = readUint16LE(wordDoc, 0x00);
  if (wIdent !== 0xa5ec && wIdent !== 0xa5dc) {
    throw new Error(
      "Versione .doc legacy non supportata. Salva il documento in formato .docx (Word) o CSV/TXT."
    );
  }

  const flags = readUint16LE(wordDoc, 0x0a);
  if ((flags & 0x0100) !== 0) {
    throw new Error(
      "Il file .doc è protetto da password in Word. Rimuovi la password o salvalo come .docx non protetto."
    );
  }

  const tableStreamName = (flags & 0x0200) !== 0 ? "1Table" : "0Table";
  const tableStream = streams.get(tableStreamName);
  const ccpText = readUint32LE(wordDoc, 0x4c);
  const fcClx = readUint32LE(wordDoc, 0x1a2);
  const lcbClx = readUint32LE(wordDoc, 0x1a6);

  if (tableStream && lcbClx > 0 && fcClx + lcbClx <= tableStream.length) {
    let pos = fcClx;
    const clxEnd = fcClx + lcbClx;

    // Skip optional Prc entries (clxt == 0x01)
    while (pos < clxEnd && tableStream[pos] === 0x01) {
      if (pos + 3 > clxEnd) break;
      const cbGrpprl = readUint16LE(tableStream, pos + 1);
      pos += 3 + cbGrpprl;
    }

    if (pos + 5 <= clxEnd && tableStream[pos] === 0x02) {
      const lcbPcdt = readUint32LE(tableStream, pos + 1);
      const plcStart = pos + 5;
      if (lcbPcdt >= 16 && plcStart + lcbPcdt <= clxEnd) {
        const pieceCount = Math.floor((lcbPcdt - 4) / 12);
        const pcdArrayStart = plcStart + (pieceCount + 1) * 4;
        const MAX_LEGACY_DOC_CHARS = 500_000;
        const pieces: string[] = [];
        let emittedChars = 0;

        for (let i = 0; i < pieceCount; i++) {
          if (emittedChars >= MAX_LEGACY_DOC_CHARS) break;
          const cpStart = readUint32LE(tableStream, plcStart + i * 4);
          const cpEnd = readUint32LE(tableStream, plcStart + (i + 1) * 4);
          if (cpEnd <= cpStart) continue;

          const pcdOff = pcdArrayStart + i * 8;
          const fcRaw = readUint32LE(tableStream, pcdOff + 2);
          const isCompressed = (fcRaw & 0x40000000) !== 0;
          const byteOffset = isCompressed ? (fcRaw & ~0x40000000) >>> 1 : fcRaw;

          const docBudget = ccpText > 0 ? Math.min(ccpText, MAX_LEGACY_DOC_CHARS) : MAX_LEGACY_DOC_CHARS;
          const remaining = Math.max(0, docBudget - emittedChars);
          const charCount = Math.min(cpEnd - cpStart, remaining);
          if (charCount <= 0) break;

          let pieceText = "";
          if (isCompressed) {
            const safeEnd = Math.min(wordDoc.length, byteOffset + charCount);
            for (let b = byteOffset; b < safeEnd; b++) {
              pieceText += decodeCp1252Byte(wordDoc[b]);
            }
          } else {
            const safeEnd = Math.min(wordDoc.length, byteOffset + charCount * 2);
            for (let b = byteOffset; b + 1 < safeEnd; b += 2) {
              pieceText += String.fromCharCode(readUint16LE(wordDoc, b));
            }
          }
          pieces.push(pieceText);
          emittedChars += charCount;
          if (emittedChars >= docBudget) break;
        }

        const joined = cleanWordBinaryText(pieces.join(""));
        if (joined.trim().length > 0) {
          return joined;
        }
      }
    }
  }

  throw new Error(
    "Impossibile estrarre l'elenco da questo file .doc binario. Aprilo in Word o LibreOffice e salvalo come .docx (o copia-incolla direttamente il testo)."
  );
}

function decodeTextBufferWithFallback(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  // If UTF-8 produced replacement characters, retry as Windows-1252 (common in Argo/Excel CSVs)
  if (utf8.includes("\uFFFD")) {
    try {
      return new TextDecoder("windows-1252").decode(bytes);
    } catch {
      let fallback = "";
      for (let i = 0; i < bytes.length; i++) {
        fallback += decodeCp1252Byte(bytes[i]);
      }
      return fallback;
    }
  }
  return utf8;
}

/**
 * Reads a locally selected roster file (`.docx`, `.doc`, `.odt`, `.csv`, `.txt`, `.tsv`)
 * 100% client-side in the browser with zero network requests.
 */
export async function extractTextFromRosterFile(file: File): Promise<ExtractedRosterDocument> {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const isWordLike = ext === "docx" || ext === "doc" || ext === "odt" || ext === "rtf";
  const maxBytes = isWordLike ? MAX_ROSTER_DOC_BYTES : MAX_ROSTER_TEXT_BYTES;

  if (file.size > maxBytes) {
    throw new Error(
      isWordLike
        ? "File troppo grande (max 5 MB). Rimuovi eventuali immagini dal documento Word o esportalo in CSV/TXT."
        : "File troppo grande (max 512 KB). Esporta solo l'elenco alunni in CSV, TXT o DOCX."
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // 1. ZIP container -> .docx or .odt
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    const zip = await JSZip.loadAsync(buffer);
    const allEntryNames = Object.keys(zip.files);
    if (allEntryNames.length > MAX_ZIP_ENTRIES) {
      throw new Error(
        `L'archivio documento contiene troppi elementi interni (${allEntryNames.length}, limite ${MAX_ZIP_ENTRIES}). Esporta solo l'elenco alunni in CSV o TXT.`
      );
    }
    const docxEntry = zip.file("word/document.xml");
    if (docxEntry) {
      const docxOverflowMsg =
        "Il documento Word compresso supera il limite di sicurezza locale. Esporta solo le tabelle alunni in CSV o TXT.";
      const xml = await readBoundedZipEntryAsUtf8(docxEntry, MAX_UNCOMPRESSED_XML_CHARS, docxOverflowMsg);
      const headerFiles = allEntryNames
        .filter((name) => /^word\/header\d*\.xml$/i.test(name))
        .sort()
        .slice(0, MAX_DOCX_HEADER_FILES);
      const headerChunks: string[] = [];
      for (const hf of headerFiles) {
        const entry = zip.file(hf);
        if (!entry) continue;
        let hXml: string;
        try {
          hXml = await readBoundedZipEntryAsUtf8(entry, MAX_HEADER_XML_BYTES, "HEADER_TOO_LARGE");
        } catch {
          continue;
        }
        const hText = extractTextFromDocxXml(hXml).trim();
        if (hText) headerChunks.push(hText);
      }
      return {
        text: extractTextFromDocxXml(xml),
        headerText: headerChunks.length > 0 ? headerChunks.join("\n") : undefined,
        format: "docx",
      };
    }
    const odtEntry = zip.file("content.xml");
    if (odtEntry) {
      const odtOverflowMsg =
        "Il documento ODT compresso supera il limite di sicurezza locale. Esporta solo l'elenco alunni in CSV o TXT.";
      const xml = await readBoundedZipEntryAsUtf8(odtEntry, MAX_UNCOMPRESSED_XML_CHARS, odtOverflowMsg);
      return { text: extractTextFromOdtXml(xml), format: "odt" };
    }
    throw new Error(
      `Il file "${file.name}" è un archivio ZIP ma non contiene un documento Word (.docx) valido.`
    );
  }

  // 2. Legacy OLE2 binary Word .doc
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return {
      text: extractTextFromLegacyBinaryDoc(bytes),
      format: "doc-binary",
    };
  }

  // 3. Text-based formats: RTF, HTML-as-.doc, or CSV/TXT/TSV
  const decoded = decodeTextBufferWithFallback(bytes);
  const head = decoded.replace(/^\uFEFF/, "").trimStart().slice(0, 512).toLowerCase();

  if (head.startsWith("{\\rtf")) {
    return { text: extractTextFromRtf(decoded), format: "doc-rtf" };
  }

  if (
    head.startsWith("<!doctype") ||
    head.startsWith("<html") ||
    head.startsWith("<table") ||
    head.startsWith("<head") ||
    head.startsWith("<meta") ||
    head.startsWith("<body") ||
    (isWordLike && /<(?:table|tr|td|p|div)\b/i.test(head))
  ) {
    return { text: extractTextFromHtmlDoc(decoded), format: "doc-html" };
  }

  return { text: decoded, format: "text" };
}

/**
 * Attempts to infer a single scholastic class code from a filename such as
 * "elenco_3B.docx", "Classe 4A INF.doc", "2AIO_IRC.docx", or "alunni-2C-2026.csv".
 * Returns empty string if no clear class token is found (e.g. "tutte_le_classi.docx").
 */
export function inferClassNameFromFilename(fileName: string): string {
  const base = String(fileName || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_\-.]+/g, " ")
    .trim();
  if (!base) return "";
  const match = base.match(
    /(?:^|\b)(?:classe|sezione|cl|sez)?\s*([1-5]\s*[°ªº^]?\s*[A-Za-z]{1,3}(?:\s+(?:INF|SIA|AFM|TUR|LES|CAT|MEC|ELE|MOD|LING|SCI|SC|CL))?)(?:\b|$)/i
  );
  if (!match) return "";
  return match[1]
    .replace(/[°ªº^]/g, "")
    .replace(/^([1-5])\s+([A-Za-z]{1,3})/, "$1$2")
    .toUpperCase()
    .trim();
}
