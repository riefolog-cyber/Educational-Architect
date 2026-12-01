import crypto from "node:crypto";

export interface StudentSessionTokenClaims {
  pin: string;
  studentId: string;
  studentEmail: string;
  exp: number;
}

const DEFAULT_STUDENT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function normalizePin(pin: string): string {
  return String(pin || "").trim().toUpperCase();
}

function normalizeEmail(email: string): string {
  return String(email || "").trim().toLowerCase();
}

function deriveTokenKey(secret: string): Buffer {
  return crypto
    .createHash("sha256")
    .update(`educational-architect:student-session-token:v1:${secret}`)
    .digest();
}

export function signStudentSessionToken(
  secret: string,
  params: { pin: string; studentId: string; studentEmail: string; ttlMs?: number }
): string {
  const cleanSecret = String(secret || "").trim();
  if (!cleanSecret) return "";
  const payload = {
    p: normalizePin(params.pin),
    s: String(params.studentId || "").trim(),
    e: normalizeEmail(params.studentEmail),
    exp: Date.now() + Math.max(60_000, params.ttlMs ?? DEFAULT_STUDENT_TOKEN_TTL_MS),
  };
  if (!payload.p || !payload.s || !payload.e) return "";
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", deriveTokenKey(cleanSecret))
    .update(`v1.${payloadB64}`)
    .digest("base64url");
  return `v1.${payloadB64}.${sigB64}`;
}

export function verifyStudentSessionToken(
  secret: string,
  token: string,
  expected: { pin?: string; studentId?: string; studentEmail?: string } = {}
): { ok: true; claims: StudentSessionTokenClaims } | { ok: false; reason: string } {
  const cleanSecret = String(secret || "").trim();
  const cleanToken = String(token || "").trim();
  if (!cleanSecret || !cleanToken) {
    return { ok: false, reason: "missing_token" };
  }
  const parts = cleanToken.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return { ok: false, reason: "malformed_token" };
  }
  const [, payloadB64, sigB64] = parts;
  const expectedSigB64 = crypto
    .createHmac("sha256", deriveTokenKey(cleanSecret))
    .update(`v1.${payloadB64}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSigB64, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, reason: "invalid_signature" };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid_payload" };
  }

  const claims: StudentSessionTokenClaims = {
    pin: normalizePin(parsed?.p),
    studentId: String(parsed?.s || "").trim(),
    studentEmail: normalizeEmail(parsed?.e),
    exp: Number(parsed?.exp || 0),
  };

  if (!Number.isFinite(claims.exp) || claims.exp < Date.now()) {
    return { ok: false, reason: "expired_token" };
  }
  if (expected.pin && claims.pin !== normalizePin(expected.pin)) {
    return { ok: false, reason: "pin_mismatch" };
  }
  if (expected.studentId && claims.studentId !== String(expected.studentId).trim()) {
    return { ok: false, reason: "student_id_mismatch" };
  }
  if (expected.studentEmail && claims.studentEmail !== normalizeEmail(expected.studentEmail)) {
    return { ok: false, reason: "email_mismatch" };
  }
  return { ok: true, claims };
}

export function hashStudentSessionToken(token: string): string {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

export function parsePrimaryTeacherEmails(
  envValue: string | undefined,
  defaults: readonly string[]
): Set<string> {
  const result = new Set<string>(
    defaults.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean)
  );
  for (const raw of String(envValue || "").split(/[,;\s]+/)) {
    const clean = raw.trim().toLowerCase();
    if (clean && clean.includes("@")) {
      result.add(clean);
    }
  }
  return result;
}
