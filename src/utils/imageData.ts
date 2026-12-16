/**
 * Images imported from Google Forms (or attached by the teacher) end up inside
 * the exam JSON, which is stored in a Firestore document (1 MiB limit) and in
 * localStorage (~5 MB per origin). A raw screenshot would blow both, so every
 * image is re-encoded in the browser before it enters the exam.
 *
 * The re-encode keeps figures readable (720 px on the long side, WebP) and
 * usually takes a 200 KB picture down to 15-40 KB.
 */

import { MAX_IMAGE_CHARS, normalizeQuestionImage } from "./googleFormsLink";

const MAX_IMAGE_SIDE = 720;
export const MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB pre-decode cap
const WEBP_QUALITY = 0.72;

export function isBlockedSvgDataUrl(src: string): boolean {
  return /^\s*data:image\/svg\+xml\b/i.test(String(src || ""));
}

const ALLOWED_RASTER_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

const ALLOWED_RASTER_EXT_RE = /\.(?:png|jpe?g|webp|gif)$/i;

/**
 * Verifies the leading magic bytes of PNG, JPEG, GIF, or WebP files so
 * disguised SVG/HTML/XML documents renamed to `.png`/`.jpg` are rejected
 * before browser image decoding.
 */
export function hasValidRasterImageMagic(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 4) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  // GIF87a / GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

export function isAllowedExamImageFile(file: { type?: string; name?: string; size?: number }): {
  allowed: boolean;
  reason?: string;
} {
  const mime = String(file?.type || "").trim().toLowerCase();
  const name = String(file?.name || "").trim().toLowerCase();
  if (mime === "image/svg+xml" || name.endsWith(".svg") || name.endsWith(".svgz")) {
    return {
      allowed: false,
      reason: "I file SVG non sono supportati per sicurezza: carica PNG, JPG, WebP o GIF.",
    };
  }
  const hasAllowedMime = ALLOWED_RASTER_MIMES.has(mime);
  const hasEmptyMimeWithRasterExt = !mime && ALLOWED_RASTER_EXT_RE.test(name);
  if (!hasAllowedMime && !hasEmptyMimeWithRasterExt) {
    return {
      allowed: false,
      reason: "Il file scelto non è un'immagine supportata (usa PNG, JPG, WebP o GIF).",
    };
  }
  if (typeof file.size === "number" && file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      allowed: false,
      reason: "Immagine originale troppo grande (limite 12 MB): riducila prima di caricarla.",
    };
  }
  return { allowed: true };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Immagine non decodificabile."));
    img.src = src;
  });
}

/**
 * Downscales and re-encodes a raster data URL. SVG data URLs are strictly rejected
 * before decoding to avoid embedded script/foreignObject payloads or decode bombs.
 * On JPEG fallback, fills a white background so transparent diagrams do not turn black.
 */
export async function compressImageSource(src: string, maxSide = MAX_IMAGE_SIDE): Promise<string> {
  if (typeof src !== "string") return "";
  const trimmed = src.trim();
  if (!trimmed) return "";
  if (isBlockedSvgDataUrl(trimmed)) return "";
  if (!/^data:image\//i.test(trimmed)) {
    return normalizeQuestionImage(trimmed);
  }
  const safeFallback = normalizeQuestionImage(trimmed);
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return safeFallback;
  }
  try {
    const img = await loadImage(trimmed);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return safeFallback;

    const scale = Math.max(width, height) > maxSide ? maxSide / Math.max(width, height) : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return safeFallback;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let out = canvas.toDataURL("image/webp", WEBP_QUALITY);
    if (!out.startsWith("data:image/webp")) {
      // JPEG has no alpha channel: paint a crisp white background so transparent PNG diagrams stay readable
      ctx.save();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      out = canvas.toDataURL("image/jpeg", WEBP_QUALITY);
    }
    const safeOut = normalizeQuestionImage(out);
    if (!safeOut || isBlockedSvgDataUrl(safeOut)) return safeFallback;
    return !safeFallback || safeOut.length < safeFallback.length ? safeOut : safeFallback;
  } catch {
    return safeFallback;
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Impossibile leggere il file immagine."));
    reader.readAsDataURL(file);
  });
}

/** Image chosen by the teacher from disk, ready to be stored in the exam. */
export async function fileToExamImage(file: File): Promise<string> {
  const check = isAllowedExamImageFile(file);
  if (!check.allowed) {
    throw new Error(check.reason || "Il file scelto non è un'immagine valida.");
  }
  if (typeof file.slice === "function") {
    const headerBuf = await file.slice(0, 16).arrayBuffer();
    if (!hasValidRasterImageMagic(new Uint8Array(headerBuf))) {
      throw new Error("Il contenuto del file non corrisponde a un'immagine PNG, JPG, WebP o GIF valida.");
    }
  }
  const raw = await readFileAsDataUrl(file);
  if (!raw || isBlockedSvgDataUrl(raw)) {
    throw new Error("Immagine vuota, non supportata o illeggibile.");
  }
  const compressed = await compressImageSource(raw);
  if (!compressed) {
    throw new Error("Impossibile elaborare l'immagine selezionata.");
  }
  if (compressed.length > MAX_IMAGE_CHARS) {
    throw new Error("Immagine troppo pesante anche dopo la compressione: ritagliala o riducila.");
  }
  return compressed;
}
