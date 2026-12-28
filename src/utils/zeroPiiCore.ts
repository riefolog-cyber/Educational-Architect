import { normalizeClassLabel } from "./classLabel";

export const ZERO_PII_SYNTHETIC_DOMAIN = "anonimo.zeropii.local";
export const ZERO_PII_SESSION_STORAGE_KEY = "ea_zeropii_unlocked_rosters_v1";

export function normalizeZeroPiiCode(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9_-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 24);
}

export function isValidZeroPiiCode(code: string): boolean {
  return /^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(normalizeZeroPiiCode(code));
}

export function inferClassFromZeroPiiCode(rawCode: string): string {
  const clean = normalizeZeroPiiCode(rawCode);
  const match = clean.match(/^([A-Z0-9]{2,12})-\d{1,3}$/);
  if (!match) return "";
  return normalizeClassLabel(match[1]);
}

export function buildZeroPiiSyntheticEmail(rawCode: string): string {
  const clean = normalizeZeroPiiCode(rawCode);
  if (!clean) return "";
  return `${clean.toLowerCase()}@${ZERO_PII_SYNTHETIC_DOMAIN}`;
}

export function isZeroPiiSyntheticEmail(email?: string | null): boolean {
  const clean = String(email || "").trim().toLowerCase();
  return clean.endsWith(`@${ZERO_PII_SYNTHETIC_DOMAIN}`);
}

export function clearZeroPiiSessionCache(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(ZERO_PII_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
}
