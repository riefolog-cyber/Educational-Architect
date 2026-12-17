import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Guardrail contro lo stesso incidente della chiave Gemini revocata:
 * fallisce se trova una chiave Google (AIza...) committata in un file
 * tracciato, tranne gli allowlist espliciti (es. config Firebase web,
 * che è una chiave client pubblica distinta dalla chiave server Gemini).
 *
 * Uso: npm run check:secrets  (incluso in `npm run lint`)
 */

const SECRET_PATTERNS: Array<{ label: string; re: RegExp; allowlistedForFirebaseConfig?: boolean }> = [
  { label: "Google API key (AIza...)", re: /AIza[0-9A-Za-z_-]{35}/g, allowlistedForFirebaseConfig: true },
  {
    label: "Private key PEM block",
    re: /-----BEGIN\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+|PGP\s+)?PRIVATE\s+KEY-----/g,
  },
  { label: "GitHub token", re: /\bgh[pousr]_[0-9A-Za-z]{36,}\b/g },
  { label: "Slack token", re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { label: "API secret key (sk-...)", re: /\bsk-(?:proj-|ant-)[0-9A-Za-z_-]{20,}\b/g },
];

// File tracciati in cui una chiave AIza client-side è attesa/accettata (mai chiavi private!).
const ALLOWLIST = new Set([
  "firebase-applet-config.json",
]);

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".aistudio"]);

function walkWorkspace(dir: string, baseDir = dir, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry) || entry === ".env" || entry.startsWith(".env.")) continue;
    const full = path.join(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkWorkspace(full, baseDir, acc);
    } else if (st.isFile()) {
      acc.push(path.relative(baseDir, full));
    }
  }
  return acc;
}

function trackedFiles(): string[] {
  if (existsSync(".git")) {
    try {
      const out = execSync("git ls-files -z", { encoding: "buffer" }).toString("utf8");
      return out.split("\0").filter(Boolean);
    } catch {
      // Fallback to directory walk if git command fails
    }
  }
  return walkWorkspace(process.cwd());
}

const offenders: Array<{ file: string; line: number; match: string; label: string }> = [];

const PUBLIC_FORBIDDEN_DOC_RE = /\.(pdf|docx?|odt|rtf|csv|tsv|xlsx?|zpkey\.json|zeropii\.json)$/i;
const publicDocOffenders: string[] = [];
const strayPublicUploadOffenders: string[] = [];

const filesToScan = Array.from(
  new Set([
    ...trackedFiles(),
    ...(existsSync("public") ? walkWorkspace("public", process.cwd()) : []),
  ])
);

const referenceCorpusParts: string[] = [];
if (existsSync("index.html")) {
  try {
    referenceCorpusParts.push(readFileSync("index.html", "utf8"));
  } catch {}
}
if (existsSync("src")) {
  for (const srcFile of walkWorkspace("src", process.cwd())) {
    if (!/\.(ts|tsx|js|jsx|css|html|json)$/i.test(srcFile)) continue;
    try {
      referenceCorpusParts.push(readFileSync(srcFile, "utf8"));
    } catch {}
  }
}
const referenceCorpus = referenceCorpusParts.join("\n");

for (const file of filesToScan) {
  const norm = file.replace(/\\/g, "/");
  if (norm.startsWith("public/") && PUBLIC_FORBIDDEN_DOC_RE.test(norm)) {
    publicDocOffenders.push(norm);
  }
  if (norm.startsWith("public/assets/aistudio/")) {
    const publicWebPath = `/${norm.slice("public/".length)}`;
    const baseName = path.basename(norm);
    if (!referenceCorpus.includes(publicWebPath) && !referenceCorpus.includes(baseName)) {
      strayPublicUploadOffenders.push(norm);
    }
  }
  let content: string;
  try {
    content = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  // Salta i binari evidenti
  if (content.includes("\u0000")) continue;
  const lines = content.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const pat of SECRET_PATTERNS) {
      if (pat.allowlistedForFirebaseConfig && ALLOWLIST.has(norm)) continue;
      for (const m of line.matchAll(pat.re)) {
        offenders.push({ file, line: i + 1, match: m[0], label: pat.label });
      }
    }
  });
}

if (publicDocOffenders.length > 0) {
  console.error(
    "\n[check:secrets] Trovato/i file documento o chiave locale in public/ (verrebbero serviti pubblicamente senza autenticazione):\n"
  );
  for (const f of publicDocOffenders) {
    console.error(`  - ${f}`);
  }
  console.error("\nRimuovi questi file da public/ prima di pubblicare l'app.\n");
  process.exit(1);
}

if (strayPublicUploadOffenders.length > 0) {
  console.error(
    "\n[check:secrets] Trovato/i allegato/i temporanei non referenziati in public/assets/aistudio/ (verrebbero copiati in dist/ pubblicamente):\n"
  );
  for (const f of strayPublicUploadOffenders) {
    console.error(`  - ${f}`);
  }
  console.error("\nRimuovi questi file temporanei da public/assets/aistudio/ prima di pubblicare l'app.\n");
  process.exit(1);
}

if (offenders.length > 0) {
  console.error(
    "\n[check:secrets] Trovato/i segreto/i o chiave/i API in file tracciati.\n" +
      "Non committare MAI chiavi segrete o chiavi private: usa variabili d'ambiente.\n"
  );
  for (const o of offenders) {
    const masked = o.match.length > 14 ? `${o.match.slice(0, 8)}...${o.match.slice(-4)}` : "***";
    console.error(`  - ${o.file}:${o.line}  [${o.label}] ${masked}`);
  }
  console.error(
    "\nSe si tratta di una chiave client Google intenzionalmente pubblica, aggiungi il file ad ALLOWLIST in scripts/check-secrets.ts.\n"
  );
  process.exit(1);
}

console.log("[check:secrets] OK: nessuna chiave segreta o documento sensibile in public/ trovato.");
