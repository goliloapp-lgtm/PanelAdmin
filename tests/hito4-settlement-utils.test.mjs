/**
 * Pruebas unitarias de utilidades y contratos Hito 4 (CF-105.1 a CF-105.10).
 *
 *   node --test tests/hito4-settlement-utils.test.mjs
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

const utils = loadTsModule("frontend_Dashboard/src/utils/settlementUtils.ts");

test("toMondayUtcMs devuelve exactamente lunes 00:00:00.000 UTC para cualquier día/huso", () => {
  const samples = [
    Date.UTC(2026, 10, 23, 0, 0, 0, 0), // Lunes
    Date.UTC(2026, 10, 25, 18, 45, 12, 345), // Miércoles tarde
    Date.UTC(2026, 10, 29, 23, 59, 59, 999), // Domingo al borde de medianoche
    Date.UTC(2026, 0, 1, 12, 0, 0, 0), // Jueves 1 ene
  ];

  for (const ms of samples) {
    const mon = utils.toMondayUtcMs(ms);
    const d = new Date(mon);
    assert.equal(d.getUTCDay(), 1, "Debe ser lunes UTC");
    assert.equal(d.getUTCHours(), 0);
    assert.equal(d.getUTCMinutes(), 0);
    assert.equal(d.getUTCSeconds(), 0);
    assert.equal(d.getUTCMilliseconds(), 0);
  }
});

test("shiftWeekUtcMs desplaza exactamente +/- 7 días manteniendo lunes 00:00 UTC", () => {
  const monday = utils.toMondayUtcMs(Date.UTC(2026, 10, 27, 15, 0, 0));
  const prev = utils.shiftWeekUtcMs(monday, -1);
  const next = utils.shiftWeekUtcMs(monday, 1);
  assert.equal(monday - prev, 7 * 24 * 60 * 60 * 1000);
  assert.equal(next - monday, 7 * 24 * 60 * 60 * 1000);
  assert.equal(new Date(prev).getUTCDay(), 1);
  assert.equal(new Date(next).getUTCDay(), 1);
});

test("validateSettlementPaymentInput exige monto <= remaining y referencia obligatoria sin '/'", () => {
  assert.ok(
    utils.validateSettlementPaymentInput(
      { method: "cash", amount: 0, reference: "CAJA-1" },
      100
    )
  );
  assert.ok(
    utils.validateSettlementPaymentInput(
      { method: "transfer", amount: 120, reference: "ACH-1" },
      100
    )
  );
  assert.ok(
    utils.validateSettlementPaymentInput(
      { method: "cash", amount: 50, reference: "   " },
      100
    )
  );
  assert.ok(
    utils.validateSettlementPaymentInput(
      { method: "transfer", amount: 50, reference: "ACH/123" },
      100
    )
  );
  assert.equal(
    utils.validateSettlementPaymentInput(
      { method: "cash", amount: 50, reference: "CAJA-8891" },
      100
    ),
    null
  );
  assert.equal(
    utils.validateSettlementPaymentInput(
      { method: "transfer", amount: 100, reference: "ACH-99213" },
      100
    ),
    null
  );
});

test("isUsableReceiptUrl rechaza 'sin-comprobante' y URLs no HTTPS", () => {
  assert.equal(utils.isUsableReceiptUrl("sin-comprobante"), false);
  assert.equal(utils.isUsableReceiptUrl(""), false);
  assert.equal(utils.isUsableReceiptUrl(null), false);
  assert.equal(utils.isUsableReceiptUrl("http://insecure.example/rec.pdf"), false);
  assert.equal(
    utils.isUsableReceiptUrl("https://storage.googleapis.com/lilo-23fef/rec.pdf"),
    true
  );
});

test("reglas de seguridad CF-105.6: cero lecturas/escrituras directas a colecciones de dinero ni almacenamiento de PAN", () => {
  const closedCollections = [
    "b2bInvoices",
    "b2bPayments",
    "b2bCardAttempts",
    "driverSettlements",
    "paymentEvents",
  ];
  const filesToCheck = [
    "frontend_PortalB2B/src/app/facturas/page.tsx",
    "frontend_PortalB2B/src/components/payments/CardPaymentModal.tsx",
    "frontend_PortalB2B/src/components/payments/BankTransferModal.tsx",
    "frontend_Dashboard/src/app/(DashboardLayout)/(B2B)/Facturacion/page.tsx",
    "frontend_Dashboard/src/app/(DashboardLayout)/(B2B)/Transferencias/page.tsx",
    "frontend_Dashboard/src/app/(DashboardLayout)/(B2B)/Liquidaciones/page.tsx",
  ];

  for (const rel of filesToCheck) {
    const content = readFileSync(resolve(REPO_ROOT, rel), "utf8");
    for (const col of closedCollections) {
      assert.equal(
        content.includes(`"${col}"`) || content.includes(`'${col}'`),
        false,
        `${rel} no debe referenciar la colección cerrada ${col}`
      );
    }
    assert.equal(
      content.includes("n1coWebhook"),
      false,
      `${rel} no debe llamar a n1coWebhook`
    );
  }

  const cardModal = readFileSync(
    resolve(REPO_ROOT, "frontend_PortalB2B/src/components/payments/CardPaymentModal.tsx"),
    "utf8"
  );
  assert.equal(cardModal.includes("localStorage"), false);
  assert.equal(cardModal.includes("sessionStorage"), false);
  assert.equal(cardModal.includes("console.log"), false);
  assert.equal(cardModal.includes("console.error"), false);
});
