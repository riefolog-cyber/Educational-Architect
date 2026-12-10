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

const KEY_RE = /AIza[0-9A-Za-z_-]{35}/g;

// File tracciati in cui una chiave AIza è attesa/accettata (client-side).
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

const offenders: Array<{ file: string; line: number; match: string }> = [];

const PUBLIC_FORBIDDEN_DOC_RE = /\.(pdf|docx?|odt|rtf|csv|tsv|xlsx?|zpkey\.json)$/i;
const publicDocOffenders: string[] = [];

for (const file of trackedFiles()) {
  const norm = file.replace(/\\/g, "/");
  if (norm.startsWith("public/") && PUBLIC_FORBIDDEN_DOC_RE.test(norm)) {
    publicDocOffenders.push(norm);
  }
  if (ALLOWLIST.has(norm)) continue;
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
    for (const m of line.matchAll(KEY_RE)) {
      offenders.push({ file, line: i + 1, match: m[0] });
    }
  });
}

if (publicDocOffenders.length > 0) {
  console.error(
    "\n[check:secrets] Trovato/i file documento o elenco in public/ (verrebbero serviti pubblicamente senza autenticazione):\n"
  );
  for (const f of publicDocOffenders) {
    console.error(`  - ${f}`);
  }
  console.error("\nRimuovi questi file da public/ prima di pubblicare l'app.\n");
  process.exit(1);
}

if (offenders.length > 0) {
  console.error(
    "\n[check:secrets] Trovata/e chiave/i API Google (AIza...) in file tracciati.\n" +
      "Non committare MAI chiavi segrete: usa una variabile d'ambiente (es. GEMINI_API_KEY).\n"
  );
  for (const o of offenders) {
    const masked = `${o.match.slice(0, 8)}...${o.match.slice(-4)}`;
    console.error(`  - ${o.file}:${o.line}  ${masked}`);
  }
  console.error(
    "\nSe si tratta di una chiave client intenzionalmente pubblica, aggiungi il file ad ALLOWLIST in scripts/check-secrets.ts.\n"
  );
  process.exit(1);
}

console.log("[check:secrets] OK: nessuna chiave API segreta o documento sensibile in public/ trovato.");
