/**
 * Pruebas unitarias de traducción de errores del circuito Hito 4 (CF-105.5 / CF-105.8 / CF-105.9)
 * tanto en Portal B2B como en Consola Dashboard.
 *
 *   node --test tests/hito4-friendly-error.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = resolve(ROOT, "..");

function loadTsModule(relPath) {
  const source = readFileSync(resolve(REPO_ROOT, relPath), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = new Function("exports", "module", outputText);
  fn(mod.exports, mod);
  return mod.exports;
}

const portalErr = loadTsModule("frontend_PortalB2B/src/lib/friendlyError.ts");
const dashErr = loadTsModule("frontend_Dashboard/src/utils/friendlyError.ts");

test("Portal B2B traduce error 'internal' de cobro sin marcar factura pidiendo no reintentar", () => {
  const msg = portalErr.formatFriendlyError({
    code: "functions/internal",
    message: "Provider confirmed charge but invoice update failed",
  });
  assert.match(msg, /NO reintentes/i);
  assert.match(msg, /soporte/i);
});

test("Portal B2B traduce transitorio de link en progreso sin asustar al usuario", () => {
  const msg = portalErr.formatFriendlyError({
    code: "functions/failed-precondition",
    message: "Ya se está generando un link de pago para esta factura",
  });
  assert.match(msg, /operación en curso/i);
});

test("Portal B2B traduce permiso exclusivo de company_admin", () => {
  const msg = portalErr.formatFriendlyError({
    code: "functions/permission-denied",
    message: "Only company_admin can list invoices",
  });
  assert.match(msg, /company_admin/);
});

test("Dashboard traduce transferencia ya decidida y errores de liquidación semanal", () => {
  const already = dashErr.formatFriendlyError({
    code: "functions/failed-precondition",
    message: "Payment is already decided in another direction",
  });
  assert.match(already, /ya fue decidida/i);

  const mondayErr = dashErr.formatFriendlyError({
    code: "functions/invalid-argument",
    message: "weekStartMs must be Monday 00:00:00.000 UTC",
  });
  assert.match(mondayErr, /lunes 00:00 UTC/i);

  const slashErr = dashErr.formatFriendlyError({
    code: "functions/invalid-argument",
    message: "reference must not contain a slash",
  });
  assert.match(slashErr, /barras/i);

  const exceedsErr = dashErr.formatFriendlyError({
    code: "functions/failed-precondition",
    message: "Settlement disbursement amount exceeds remaining balance",
  });
  assert.match(exceedsErr, /supera el saldo pendiente/i);
});
