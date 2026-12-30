/**
 * Verifica que las acciones exclusivas de superAdmin (CF-110, 2026-12-30)
 * estén gateadas en UI y que EditPassengerModal no envíe el documento completo
 * (evitando tocar `users.role` u otros campos protegidos).
 *
 *   node --test tests/superadmin-ui-gates.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");

for (const [label, relPath] of [
  [
    "EditDriverModal",
    "src/app/(DashboardLayout)/(Conductores)/_components/EditDriverModal.tsx",
  ],
  [
    "EditRiderModal",
    "src/app/(DashboardLayout)/(Conductores)/_components/EditRiderModal.tsx",
  ],
  [
    "EditPassengerModal",
    "src/app/(DashboardLayout)/components/dashboard/EditPassengerModal.tsx",
  ],
  ["maintenance/page", "src/app/(DashboardLayout)/maintenance/page.tsx"],
]) {
  test(`${label} consulta getSessionClaims().superAdmin para acciones destructivas`, () => {
    const src = read(relPath);
    assert.ok(src.includes("getSessionClaims"), `${label} debe leer getSessionClaims`);
    assert.ok(src.includes("claims.superAdmin"), `${label} debe verificar claims.superAdmin`);
    assert.ok(src.includes("isSuperAdmin"), `${label} debe gatear UI con isSuperAdmin`);
  });
}

test("EditRiderModal mantiene deactivateDriverCallable habilitado sin exigir superAdmin", () => {
  const src = read(
    "src/app/(DashboardLayout)/(Conductores)/_components/EditRiderModal.tsx"
  );
  assert.ok(src.includes("deactivateDriverCallable("));
  const handleUpdateBlock = src.slice(
    src.indexOf("const handleUpdate"),
    src.indexOf("const handleDeleteConfirm")
  );
  assert.equal(handleUpdateBlock.includes("isSuperAdmin"), false);
});

test("EditPassengerModal actualiza solo campos de perfil permitidos, no el objeto completo", () => {
  const src = read(
    "src/app/(DashboardLayout)/components/dashboard/EditPassengerModal.tsx"
  );
  assert.equal(/updateUser\(\s*passenger\.id\s*,\s*values\s*\)/.test(src), false);
  assert.ok(src.includes("firstName: values.firstName"));
  assert.ok(src.includes("lastName: values.lastName"));
  assert.ok(src.includes("email: values.email"));
  assert.ok(src.includes("phone: values.phone"));
});

test("friendlyError reconoce mensajes 'only a superadmin' de limpiezas y borrados", () => {
  const src = read("src/utils/friendlyError.ts");
  assert.ok(src.includes("only a superadmin"));
  assert.ok(src.includes("only a super-admin"));
});
