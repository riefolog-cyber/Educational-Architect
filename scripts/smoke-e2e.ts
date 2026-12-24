/**
 * Automated HTTP + API Contract + Security Header + Build Artifact E2E Smoke Suite.
 *
 * Boots the real Express 5 application on an ephemeral localhost port (or targets
 * SMOKE_BASE_URL if provided) and verifies core endpoints, fail-closed auth boundaries,
 * input validation, security headers, static isolation, and production dist/ integrity.
 *
 * Note: No headless browser binary (Chromium/Playwright) is installed in this container,
 * so DOM visual rendering is covered via Vite production bundle verification + static checks.
 *
 * Run with: npm run test:smoke
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";

process.env.DISABLE_AUTO_LISTEN = "1";
process.env.DISABLE_AI_CALLS = process.env.DISABLE_AI_CALLS || "1";
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "smoke-e2e-placeholder-key";

let passed = 0;
let failed = 0;

async function smokeCheck(name: string, fn: () => Promise<void>) {
  const started = Date.now();
  try {
    await fn();
    passed++;
    console.log(`✓ [SMOKE] ${name} (${Date.now() - started}ms)`);
  } catch (err: any) {
    failed++;
    console.error(`✗ [SMOKE] ${name}`);
    console.error(" ", err?.stack || err?.message || err);
  }
}

async function main() {
  const { app, isForbiddenStaticAssetPath } = await import("../server");

  const externalBaseUrl = String(process.env.SMOKE_BASE_URL || "").trim().replace(/\/+$/, "");
  let server: http.Server | null = null;
  let baseUrl = externalBaseUrl;

  if (!baseUrl) {
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }

  try {
    await smokeCheck("GET /api/health returns 200 with strict API security headers and no ETag", async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
      assert.equal(
        res.headers.get("content-security-policy"),
        "default-src 'none'; base-uri 'none'; form-action 'none'"
      );
      assert.ok(
        String(res.headers.get("cache-control") || "").includes("no-store"),
        "Cache-Control must include no-store"
      );
      assert.equal(res.headers.get("etag"), null, "API no-store responses must not emit ETag");
      const body = (await res.json()) as Record<string, unknown>;
      assert.equal(body.status, "healthy");
    });

    await smokeCheck("GET /api/evaluate/warmup responds 200 JSON", async () => {
      const res = await fetch(`${baseUrl}/api/evaluate/warmup`);
      assert.equal(res.status, 200);
      const ct = String(res.headers.get("content-type") || "");
      assert.ok(ct.includes("application/json"), `Expected JSON content-type, got ${ct}`);
    });

    await smokeCheck("Express 5 /api catch-all returns JSON 404 (never HTML) for unknown GET & POST", async () => {
      for (const method of ["GET", "POST"] as const) {
        const res = await fetch(`${baseUrl}/api/smoke-route-does-not-exist`, {
          method,
          headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
          body: method === "POST" ? JSON.stringify({}) : undefined,
        });
        assert.equal(res.status, 404, `${method} unknown /api route must return 404`);
        const ct = String(res.headers.get("content-type") || "");
        assert.ok(ct.includes("application/json"), `${method} unknown /api route must return JSON`);
        const body = (await res.json()) as Record<string, unknown>;
        assert.ok(typeof body.error === "string" && body.error.length > 0);
      }
    });

    await smokeCheck("Malformed JSON and top-level array bodies are cleanly rejected with 400 JSON", async () => {
      const malformed = await fetch(`${baseUrl}/api/live/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{broken-json",
      });
      assert.equal(malformed.status, 400);
      const malformedText = await malformed.text();
      assert.ok(!malformedText.includes("SyntaxError"), "Error response must not leak raw stack/SyntaxError");

      const arrayBody = await fetch(`${baseUrl}/api/live/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "[]",
      });
      assert.equal(arrayBody.status, 400);
    });

    await smokeCheck("POST /api/live/heartbeat validates missing required fields with 400", async () => {
      const res = await fetch(`${baseUrl}/api/live/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "", studentKey: "" }),
      });
      assert.equal(res.status, 400);
    });

    await smokeCheck("Teacher-protected API routes fail closed (401) without Bearer auth token", async () => {
      const protectedCalls: Array<{ method: "GET" | "POST"; path: string; body?: unknown }> = [
        { method: "GET", path: "/api/live/sessions" },
        { method: "POST", path: "/api/session/prepare", body: { rawExamData: {} } },
        { method: "POST", path: "/api/google/forms-direct", body: { formUrl: "https://docs.google.com/forms/d/abc/edit" } },
      ];
      for (const call of protectedCalls) {
        const res = await fetch(`${baseUrl}${call.path}`, {
          method: call.method,
          headers: call.body ? { "Content-Type": "application/json" } : undefined,
          body: call.body ? JSON.stringify(call.body) : undefined,
        });
        assert.equal(
          res.status,
          401,
          `${call.method} ${call.path} must fail closed with 401 when unauthenticated`
        );
      }
    });

    await smokeCheck("Static path guard blocks server bundles, maps, env, and rules files", async () => {
      const forbidden = [
        "/server.cjs",
        "/server.cjs.map",
        "/%73erver.cjs",
        "/.env",
        "/.env.local",
        "/firestore.rules",
        "/package.json",
        "/../server.ts",
      ];
      for (const p of forbidden) {
        assert.equal(isForbiddenStaticAssetPath(p), true, `Expected ${p} to be blocked`);
      }
      const allowed = ["/index.html", "/manifest.webmanifest", "/assets/index-abc123.js"];
      for (const p of allowed) {
        assert.equal(isForbiddenStaticAssetPath(p), false, `Expected ${p} to be allowed`);
      }
    });

    await smokeCheck("Production dist/ artifacts, PWA files, and lazy TeacherDashboard chunks are intact", async () => {
      const distDir = path.resolve(process.cwd(), "dist");
      if (!fs.existsSync(distDir)) {
        console.log("  (dist/ non presente: esegui `npm run build` per verificare gli artefatti statici)");
        return;
      }

      for (const rel of ["index.html", "manifest.webmanifest", "sw.js", "server.cjs"]) {
        const full = path.join(distDir, rel);
        assert.ok(fs.existsSync(full), `Missing expected build artifact: dist/${rel}`);
      }

      const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
      const assetRefs = Array.from(html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)).map(
        (m) => m[1]
      );
      assert.ok(assetRefs.length > 0, "dist/index.html must reference built /assets/* bundles");
      for (const ref of assetRefs) {
        const assetPath = path.join(distDir, ref.replace(/^\/+/, ""));
        assert.ok(fs.existsSync(assetPath), `Referenced asset missing in dist/: ${ref}`);
      }

      const assetsDir = path.join(distDir, "assets");
      const assetFiles = fs.readdirSync(assetsDir);
      assert.ok(
        assetFiles.some((f) => /^TeacherByStudentTab-.*\.js$/.test(f)),
        "Expected code-split TeacherByStudentTab chunk in dist/assets/"
      );
      assert.ok(
        assetFiles.some((f) => /^TeacherByClassTab-.*\.js$/.test(f)),
        "Expected code-split TeacherByClassTab chunk in dist/assets/"
      );
      assert.ok(
        assetFiles.some((f) => /^TeacherChronologicalTable-.*\.js$/.test(f)),
        "Expected code-split TeacherChronologicalTable chunk in dist/assets/"
      );
    });
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
  }

  console.log(`\nSmoke E2E completato: ${passed} controlli superati, ${failed} falliti.`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Smoke E2E fatal error:", err);
  process.exit(1);
});
