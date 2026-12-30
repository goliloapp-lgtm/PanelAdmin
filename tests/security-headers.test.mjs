/**
 * Verifica las cabeceras de seguridad y ajustes de CSP del panel admin
 * (auditorias 2026-12-22 y 2026-12-30, puntos 2 y 4).
 *
 *   node --test tests/security-headers.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = resolve(ROOT, "next.config.js");

function loadNextConfig(envOverrides = {}) {
  const prev = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  delete require.cache[configPath];
  try {
    return require(configPath);
  } finally {
    delete require.cache[configPath];
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function getDirective(csp, name) {
  return csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `) || part === name);
}

test("poweredByHeader esta desactivado y emite cabeceras base de seguridad", async () => {
  const cfg = loadNextConfig({ NODE_ENV: "production", CSP_ENFORCE: undefined });
  assert.equal(cfg.poweredByHeader, false);

  const rules = await cfg.headers();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].source, "/(.*)");

  const map = new Map(rules[0].headers.map((h) => [h.key, h.value]));
  assert.equal(
    map.get("Strict-Transport-Security"),
    "max-age=31536000; includeSubDomains; preload"
  );
  assert.equal(map.get("X-Frame-Options"), "DENY");
  assert.equal(map.get("X-Content-Type-Options"), "nosniff");
  assert.equal(map.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(
    map.get("Permissions-Policy"),
    "camera=(), microphone=(), geolocation=()"
  );
});

test("CSP por defecto usa Report-Only con origenes de Cloudflare Insights y Firebase RTDB", async () => {
  const cfg = loadNextConfig({ NODE_ENV: "production", CSP_ENFORCE: undefined });
  const rules = await cfg.headers();
  const map = new Map(rules[0].headers.map((h) => [h.key, h.value]));

  assert.equal(map.has("Content-Security-Policy"), false);
  const csp = map.get("Content-Security-Policy-Report-Only");
  assert.ok(csp, "Debe emitir Content-Security-Policy-Report-Only por defecto");

  const scriptSrc = getDirective(csp, "script-src");
  assert.ok(scriptSrc.includes("https://static.cloudflareinsights.com"));
  assert.ok(scriptSrc.includes("https://*.firebaseio.com"));
  assert.ok(scriptSrc.includes("https://apis.google.com"));
  assert.equal(scriptSrc.includes("'unsafe-eval'"), false);

  const connectSrc = getDirective(csp, "connect-src");
  assert.ok(connectSrc.includes("https://cloudflareinsights.com"));
  assert.ok(connectSrc.includes("https://*.firebaseio.com"));
  assert.ok(connectSrc.includes("wss://*.firebaseio.com"));

  const frameSrc = getDirective(csp, "frame-src");
  assert.ok(frameSrc.includes("https://accounts.google.com"));
  assert.ok(frameSrc.includes("https://*.firebaseapp.com"));
});

test("CSP_ENFORCE=true activa Content-Security-Policy en modo estricto", async () => {
  const cfg = loadNextConfig({ NODE_ENV: "production", CSP_ENFORCE: "true" });
  const rules = await cfg.headers();
  const map = new Map(rules[0].headers.map((h) => [h.key, h.value]));

  assert.equal(map.has("Content-Security-Policy-Report-Only"), false);
  const csp = map.get("Content-Security-Policy");
  assert.ok(csp, "Debe emitir Content-Security-Policy cuando CSP_ENFORCE=true");
  assert.equal(getDirective(csp, "frame-ancestors"), "frame-ancestors 'none'");
  assert.equal(
    getDirective(csp, "upgrade-insecure-requests"),
    "upgrade-insecure-requests"
  );
});

test("Next.js en package.json e instalado es >= 16.5.3", () => {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  const installed = JSON.parse(
    readFileSync(resolve(ROOT, "node_modules/next/package.json"), "utf8")
  );
  const parse = (v) =>
    v
      .replace(/^[^\d]*/, "")
      .split(".")
      .map((n) => Number.parseInt(n, 10));
  const gte = (a, b) =>
    a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] >= b[2];

  assert.ok(
    gte(parse(pkg.dependencies.next), [16, 5, 3]),
    `package.json next=${pkg.dependencies.next} debe ser >= 16.5.3`
  );
  assert.ok(
    gte(parse(installed.version), [16, 5, 3]),
    `node_modules next=${installed.version} debe ser >= 16.5.3`
  );
});
