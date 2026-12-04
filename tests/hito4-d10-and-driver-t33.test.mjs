/**
 * Pruebas unitarias de integración D10 (S6 cadencia programada), D12 (filtro facturas pagadas)
 * y T33 (CF-105.11 pantalla de liquidaciones en app_Driver).
 *
 *   node --test tests/hito4-d10-and-driver-t33.test.mjs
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

const cadence = loadTsModule("frontend_Dashboard/src/utils/cadenceUtils.ts");

test("cadenceUtils formatea etiquetas de cadencia y el aviso programado D10 S6", () => {
  assert.equal(cadence.formatCadenceLabel("weekly"), "Semanal");
  assert.equal(cadence.formatCadenceLabel("monthly"), "Mensual");
  assert.equal(cadence.formatCadenceLabel("semi-monthly"), "Quincenal");
  assert.equal(cadence.formatCadenceLabel(null), "Heredada de empresa");

  const label = cadence.formatPendingCadenceLabel({
    budgetPeriod: "weekly",
    effectiveFromMs: Date.UTC(2026, 11, 1, 0, 0, 0, 0),
  });
  assert.match(label, /Cambia a Semanal el/i);
  assert.match(label, /2026/);
  assert.equal(cadence.formatPendingCadenceLabel(undefined), null);
});

test("D10 S6: Dashboard y Portal B2B preservan budgetWindowPeriod y budgetPeriodPending", () => {
  const dashService = readFileSync(
    resolve(REPO_ROOT, "frontend_Dashboard/src/services/b2b/companyService.ts"),
    "utf8"
  );
  assert.ok(dashService.includes("budgetWindowPeriod"));
  assert.ok(dashService.includes("budgetPeriodPending"));
  assert.ok(dashService.includes("payload.budgetPeriod"));

  const portalPage = readFileSync(
    resolve(REPO_ROOT, "frontend_PortalB2B/src/app/page.tsx"),
    "utf8"
  );
  assert.ok(portalPage.includes("budgetWindowPeriod"));
  assert.ok(portalPage.includes("budgetPeriodPending"));
});

test("T33 / CF-105.11: app_Driver llama listMyDriverSettlements sin argumentos y respeta privacidad", () => {
  const service = readFileSync(
    resolve(REPO_ROOT, "app_Driver/services/driverSettlementService.ts"),
    "utf8"
  );
  const screen = readFileSync(
    resolve(REPO_ROOT, "app_Driver/app/settlements.tsx"),
    "utf8"
  );

  assert.ok(service.includes("'listMyDriverSettlements'"));
  assert.ok(service.includes("listMyDriverSettlementsCallable({})"));
  assert.equal(/\bdriverId\s*:/.test(service), false);
  assert.equal(/\blimit\s*:/.test(service), false);

  assert.ok(screen.includes("windowWeeks"));
  assert.equal(screen.includes('"driverSettlements"'), false);
  assert.equal(screen.includes("'driverSettlements'"), false);
  assert.equal(screen.includes("paidBy"), false);
  assert.equal(screen.includes("entryId"), false);
  assert.equal(screen.includes("receiptUrl"), false);
});
