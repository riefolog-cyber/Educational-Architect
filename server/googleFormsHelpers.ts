/**
 * Bounded upstream HTTP response readers, raster/PDF magic-byte validators,
 * Google Forms/Apps Script host allowlists, and OAuth CSRF state helpers
 * extracted from server.ts for modularity and direct unit testability.
 */

import crypto from "crypto";
import type express from "express";

export const OAUTH_STATE_MAX_AGE_MS = 15 * 60 * 1000;
export const ALLOWED_FORM_IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp|gif)$/i;
export const SAFE_HOST_HEADER_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
export const OAUTH_NONCE_COOKIE_NAME = "ea_gforms_oauth_nonce";

/** Reads a Fetch Response body with an enforced streaming byte cap (prevents unbounded RAM allocation). */
export async function readResponseBytesWithLimit(response: Response, maxBytes: number): Promise<Buffer | null> {
  const body = response.body;
  if (!body || typeof body.getReader !== "function") {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) return null;
    return Buffer.from(ab);
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(
      chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)),
      total
    );
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  }
}

/** Reads and parses an upstream JSON Response with an enforced Content-Length + streaming byte cap. */
export async function readJsonResponseWithLimit<T = any>(response: Response, maxBytes: number): Promise<T | null> {
  const declaredLen = Number(response?.headers?.get?.("content-length") || "0");
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    await response?.body?.cancel?.().catch(() => {});
    return null;
  }
  if (response?.body && typeof response.body.getReader === "function") {
    const bytes = await readResponseBytesWithLimit(response, maxBytes);
    if (!bytes || bytes.length === 0) return null;
    try {
      return JSON.parse(bytes.toString("utf-8")) as T;
    } catch {
      return null;
    }
  }
  if (typeof response?.arrayBuffer === "function") {
    const bytes = await readResponseBytesWithLimit(response, maxBytes);
    if (!bytes || bytes.length === 0) return null;
    try {
      return JSON.parse(bytes.toString("utf-8")) as T;
    } catch {
      return null;
    }
  }
  if (typeof response?.text === "function") {
    const txt = await response.text().catch(() => "");
    if (!txt || Buffer.byteLength(txt, "utf8") > maxBytes) return null;
    try {
      return JSON.parse(txt) as T;
    } catch {
      return null;
    }
  }
  if (typeof response?.json === "function") {
    const parsed = await response.json().catch(() => null);
    if (parsed === null || parsed === undefined) return null;
    try {
      if (Buffer.byteLength(JSON.stringify(parsed), "utf8") > maxBytes) return null;
    } catch {
      return null;
    }
    return parsed as T;
  }
  return null;
}

/** Reads a short sanitized error snippet from an upstream Response with a 32 KB streaming cap. */
export async function readBoundedErrorSnippet(response: Response, maxChars = 220): Promise<string> {
  try {
    const bytes = await readResponseBytesWithLimit(response, 32 * 1024);
    const txt = bytes
      ? bytes.toString("utf-8")
      : typeof response?.text === "function"
      ? await response.text().catch(() => "")
      : "";
    return txt.replace(/\s+/g, " ").trim().slice(0, maxChars);
  } catch {
    return "";
  }
}

export function isValidPdfBase64Header(raw: string): boolean {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^data:application\/pdf;base64,/i, "")
    .replace(/\s+/g, "");
  if (cleaned.length < 12) return false;
  const prefix = cleaned.slice(0, 16);
  if (!/^[A-Za-z0-9+/=]+$/.test(prefix)) return false;
  try {
    const header = Buffer.from(prefix, "base64").subarray(0, 5).toString("ascii");
    return header === "%PDF-";
  } catch {
    return false;
  }
}

export function isAllowedAppsScriptHost(urlObj: URL): boolean {
  if (urlObj.protocol !== "https:") return false;
  if (urlObj.username || urlObj.password || urlObj.port) return false;
  const host = urlObj.hostname.toLowerCase();
  return (
    host === "script.google.com" ||
    host === "script.googleusercontent.com" ||
    host === "accounts.google.com"
  );
}

export function isAllowedGoogleImageHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== "443") return false;
    const h = u.hostname.toLowerCase();
    return (
      h === "forms.googleapis.com" ||
      h === "docs.google.com" ||
      h === "drive.google.com" ||
      h === "docs.googleusercontent.com" ||
      h === "drive-thirdparty.googleusercontent.com" ||
      /^lh[3-6]\.googleusercontent\.com$/.test(h)
    );
  } catch {
    return false;
  }
}

export function isAllowedFormImageContentType(contentType: string): boolean {
  const clean = String(contentType || "").split(";")[0].trim().toLowerCase();
  return ALLOWED_FORM_IMAGE_MIME_RE.test(clean);
}

export function sanitizeHostHeader(raw: string): string {
  const first = String(raw || "").split(",")[0].trim();
  if (!first || first.length > 253 || first.includes("..")) return "";
  return SAFE_HOST_HEADER_RE.test(first) ? first : "";
}

export function readCookieValue(req: express.Request, name: string): string {
  const raw = String(req.headers.cookie || "");
  if (!raw || raw.length > 8192) return "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const val = part.slice(idx + 1).trim();
      if (val.length > 512) return "";
      try {
        return decodeURIComponent(val);
      } catch {
        return "";
      }
    }
  }
  return "";
}

export function buildOAuthNonceCookieHeader(value: string, maxAgeSec: number, isHttps: boolean): string {
  const attrs = [
    `${OAUTH_NONCE_COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/api/google/oauth",
    `Max-Age=${maxAgeSec}`,
    "HttpOnly",
  ];
  if (isHttps) {
    attrs.push("Secure", "SameSite=None", "Partitioned");
  } else {
    attrs.push("SameSite=Lax");
  }
  return attrs.join("; ");
}

/** `state` firmato + legato a un nonce browser-bound contro CSRF OAuth. */
export function signGoogleState(formId: string, nonce: string, secret: string): string {
  const body = Buffer.from(JSON.stringify({ formId, nonce, ts: Date.now() }), "utf8").toString("base64url");
  const mac = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verifyGoogleState(state: string, expectedNonce: string, secret: string): { formId: string } | null {
  const cleanState = String(state || "");
  if (!cleanState || cleanState.length > 2048 || !expectedNonce) return null;
  const parts = cleanState.split(".");
  if (parts.length !== 2) return null;
  const [body, mac] = parts;
  if (!body || !mac) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const given = Buffer.from(mac);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      formId?: unknown;
      nonce?: unknown;
      ts?: unknown;
    };
    const formId = typeof parsed.formId === "string" ? parsed.formId.trim() : "";
    const stateNonce = typeof parsed.nonce === "string" ? parsed.nonce.trim() : "";
    const ts = Number(parsed.ts);
    if (!formId || !stateNonce || !Number.isFinite(ts) || Date.now() - ts > OAUTH_STATE_MAX_AGE_MS) return null;
    const givenNonceBuf = Buffer.from(stateNonce);
    const expectedNonceBuf = Buffer.from(expectedNonce);
    if (
      givenNonceBuf.length !== expectedNonceBuf.length ||
      !crypto.timingSafeEqual(givenNonceBuf, expectedNonceBuf)
    ) {
      return null;
    }
    return { formId };
  } catch {
    return null;
  }
}

/** Rileva il MIME raster reale dai magic bytes (PNG, JPEG, GIF, WebP, AVIF); restituisce "" per qualsiasi altro contenuto. */
export function detectRasterImageMime(bytes: Uint8Array | Buffer): string {
  if (!bytes || bytes.length < 12) return "";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // AVIF / ISO BMFF: ....ftyp(avif|avis|mif1)
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === "avif" || brand === "avis" || brand === "mif1") {
      return "image/avif";
    }
  }
  return "";
}

/** Verifica la firma binaria (magic bytes) dei formati immagine raster supportati (PNG, JPEG, GIF, WebP, AVIF). */
export function isValidRasterImageBytes(bytes: Uint8Array | Buffer): boolean {
  return Boolean(detectRasterImageMime(bytes));
}

/** Raccoglie i `contentUri` delle immagini presenti nel payload della Forms API. */
export function collectFormImageUris(value: unknown, out: Set<string>, depth = 0): void {
  if (depth > 20 || !value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((entry) => collectFormImageUris(entry, out, depth + 1));
    return;
  }
  const obj = value as Record<string, unknown>;
  const uri = obj.contentUri;
  if (typeof uri === "string" && /^https:\/\/forms\.googleapis\.com\//.test(uri)) out.add(uri);
  Object.values(obj).forEach((entry) => collectFormImageUris(entry, out, depth + 1));
}
