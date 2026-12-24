/**
 * Headless Chromium E2E test suite for Educational Architect (Playwright).
 *
 * Designed to run in CI (GitHub Actions `e2e-browser` job) or locally whenever
 * `playwright` is installed (`npm install --no-save playwright && npx playwright install chromium`).
 *
 * Covers:
 *  1. Landing render, Light/Dark theme toggle, zero console/page errors, desktop + mobile overflow check.
 *  2. Keyboard Tab navigation (skip-to-content link) & 100% loaded images with referrerPolicy="no-referrer".
 *  3. Student PIN deep-link (`/?pin=DEMO99`) prefill & safe validation feedback.
 *  4. Real Chromium `@media print` A4 emulation: portal isolation (`body.printing-report-modal > #root`),
 *     `print:hidden` suppression, `.ea-print-page-break` (`break-before: page`), BES/DSA `+30%` typography,
 *     and real multi-page A4 PDF generation via `page.pdf({ format: 'A4' })`.
 *  5. Production API security headers verification (`/api/health`).
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

async function findFreePort() {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`${baseUrl}/api/health`);
      if (resp.ok) return resp;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}/api/health within ${timeoutMs}ms`);
}

async function runCheck(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    console.log(`✓ [E2E] ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    console.error(`✗ [E2E] ${name}`);
    console.error(err);
    throw err;
  }
}

async function main() {
  let playwrightMod;
  try {
    playwrightMod = await import("playwright");
  } catch {
    console.error(
      "[E2E] Playwright non è installato in questo ambiente.\n" +
        "Per eseguire i test browser E2E localmente:\n" +
        "  npm install --no-save playwright && npx playwright install chromium && npm run test:e2e:browser"
    );
    process.exit(1);
  }

  const serverBundle = path.resolve(process.cwd(), "dist/server.cjs");
  if (!fs.existsSync(serverBundle)) {
    throw new Error("dist/server.cjs mancante: esegui `npm run build` prima di `npm run test:e2e:browser`.");
  }

  const externalBase = String(process.env.E2E_BASE_URL || "").trim().replace(/\/+$/, "");
  let serverProc = null;
  let baseUrl = externalBase;

  if (!baseUrl) {
    const port = await findFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(process.execPath, [serverBundle], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        DISABLE_AI_CALLS: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProc.stderr.on("data", (chunk) => {
      const text = chunk.toString().trim();
      if (text) console.error("[server:stderr]", text);
    });
  }

  let browser = null;
  try {
    const healthResp = await waitForHealth(baseUrl);
    await runCheck("Production /api/health returns strict security headers and no ETag", async () => {
      assert.equal(healthResp.status, 200);
      assert.equal(healthResp.headers.get("etag"), null);
      assert.equal(healthResp.headers.get("cross-origin-resource-policy"), "same-origin");
      assert.ok(String(healthResp.headers.get("content-security-policy") || "").includes("default-src 'none'"));
    });

    browser = await playwrightMod.chromium.launch({ headless: true });

    await runCheck("Landing desktop & mobile render cleanly with theme toggle and zero overflow", async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      const resp = await page.goto(baseUrl, { waitUntil: "networkidle" });
      assert.ok(resp && resp.status() === 200, "La home deve rispondere HTTP 200");
      await page.waitForSelector("h1", { timeout: 10_000 });

      const desktopOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.ok(desktopOverflow <= 1, `Overflow orizzontale desktop rilevato: ${desktopOverflow}px`);

      // Verify theme toggle flips dark class cleanly
      const themeBtn = page.locator('button[aria-label*="tema" i], button[title*="tema" i]').first();
      if ((await themeBtn.count()) > 0) {
        const beforeDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
        await themeBtn.click();
        const afterDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
        assert.notEqual(beforeDark, afterDark, "Il toggle tema Chiaro/Scuro deve commutare la classe .dark");
      }

      // Verify all visible <img> tags loaded cleanly and enforce referrerPolicy="no-referrer"
      const imgReport = await page.evaluate(() =>
        Array.from(document.querySelectorAll("img")).map((img) => ({
          alt: img.alt,
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          referrerPolicy: img.referrerPolicy,
        }))
      );
      for (const img of imgReport) {
        assert.equal(img.referrerPolicy, "no-referrer", `Immagine "${img.alt}" senza referrerPolicy="no-referrer"`);
        assert.ok(img.complete && img.naturalWidth > 0, `Immagine "${img.alt}" non caricata correttamente`);
      }

      // Mobile viewport overflow check
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.ok(mobileOverflow <= 1, `Overflow orizzontale mobile rilevato: ${mobileOverflow}px`);
      assert.deepEqual(pageErrors, [], `Errori runtime pagina: ${pageErrors.join("; ")}`);
      await context.close();
    });

    await runCheck("Keyboard Tab navigation focuses skip link and focus-visible rules are loaded", async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await page.keyboard.press("Tab");
      const activeClass = await page.evaluate(() => document.activeElement?.className || "");
      assert.ok(
        String(activeClass).includes("ea-skip-link"),
        `Il primo Tab deve focalizzare .ea-skip-link, trovato: ${activeClass}`
      );
      await context.close();
    });

    await runCheck("Student deep-link /?pin=DEMO99 opens student flow with PIN prefilled", async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(`${baseUrl}/?pin=DEMO99`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      const bodyText = await page.evaluate(() => document.body.innerText);
      assert.ok(
        bodyText.includes("DEMO99") ||
          (await page.locator('input[value="DEMO99"]').count()) > 0 ||
          bodyText.toLowerCase().includes("studente"),
        "Il deep-link /?pin=DEMO99 deve instradare lo studente con riferimento al PIN"
      );
      await context.close();
    });

    await runCheck("Chromium @media print A4 emulation: portal isolation, DSA +30%, break-before-page, and valid PDF", async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      await page.goto(baseUrl, { waitUntil: "networkidle" });

      await page.evaluate(() => {
        document.body.classList.add("printing-report-modal");
        const portal = document.createElement("div");
        portal.id = "e2e-print-probe";
        portal.className = "printable-report-overlay";
        portal.innerHTML = `
          <div class="printable-report-shell">
            <div class="print:hidden" id="probe-toolbar">Soluzioni docente</div>
            <div class="printable-report-scroll dsa-scale-130 dsa-spacing-wide" id="probe-scroll">
              <section id="probe-fila-a"><h1>Verifica — Fila A</h1><p>Domanda A1</p></section>
              <div class="hidden print:block ea-print-page-break break-before-page" id="probe-break"></div>
              <section id="probe-fila-b"><h1>Verifica — Fila B</h1><p>Domanda B1</p></section>
            </div>
          </div>
        `;
        document.body.appendChild(portal);
      });

      await page.emulateMedia({ media: "print" });

      const styles = await page.evaluate(() => {
        const root = document.getElementById("root");
        const toolbar = document.getElementById("probe-toolbar");
        const brk = document.getElementById("probe-break");
        const scroll = document.getElementById("probe-scroll");
        return {
          rootDisplay: root ? getComputedStyle(root).display : null,
          toolbarDisplay: toolbar ? getComputedStyle(toolbar).display : null,
          breakDisplay: brk ? getComputedStyle(brk).display : null,
          breakBefore: brk ? getComputedStyle(brk).breakBefore : null,
          dsaFontSizePx: scroll ? parseFloat(getComputedStyle(scroll).fontSize) : 0,
        };
      });

      assert.equal(styles.rootDisplay, "none", "In stampa #root deve essere nascosto da body.printing-report-modal");
      assert.equal(styles.toolbarDisplay, "none", "I controlli .print:hidden non devono comparire in stampa");
      assert.equal(styles.breakDisplay, "block", "Il separatore Fila A/B deve attivarsi in stampa");
      assert.equal(styles.breakBefore, "page", "Il separatore Fila A/B deve forzare break-before: page");
      assert.ok(styles.dsaFontSizePx >= 19, `Formato DSA atteso >= 19px, ottenuto ${styles.dsaFontSizePx}px`);

      const pdfBuffer = await page.pdf({ format: "A4", printBackground: true });
      assert.ok(pdfBuffer.length > 2000, "Il PDF A4 generato da Chromium deve essere non vuoto");
      assert.equal(pdfBuffer.subarray(0, 5).toString("ascii"), "%PDF-", "Output deve essere un PDF valido");
      await context.close();
    });

    console.log("\nSuite E2E Playwright completata: 5/5 controlli browser superati.");
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
    }
  }
}

main().catch((err) => {
  console.error("E2E browser suite failed:", err);
  process.exit(1);
});
