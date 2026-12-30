/**
 * Asignar rol va por el callable `assignUserRole` (CF-110, 2026-12-30).
 *
 * La regla de Firestore dejó de permitir que el cliente escriba `users/{uid}.role`
 * (ni el dueño ni el admin): la asignación valida claims + país y audita en el
 * servidor. Los dos modales del panel dejaron de hacer `updateUser(uid, { role })`.
 *
 *   node --test tests/assign-role-callable.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");

const assign = read(
  "src/app/(DashboardLayout)/Employees/_components/AssignRoleModal.tsx"
);
const edit = read(
  "src/app/(DashboardLayout)/Employees/_components/EditEmployeeModal.tsx"
);
const functions = read("src/utils/functions.ts");

for (const [name, source] of [
  ["AssignRoleModal", assign],
  ["EditEmployeeModal", edit],
]) {
  test(`${name} asigna el rol por el callable, no con updateUser`, () => {
    assert.ok(
      source.includes("assignUserRoleCallable("),
      `${name} no llama al callable`
    );
    assert.equal(
      /updateUser\([^)]*\{\s*role\s*:/.test(source),
      false,
      `${name} sigue escribiendo role con updateUser`
    );
    assert.equal(
      source.includes("from \"@/utils/user\""),
      false,
      `${name} conserva el import de updateUser`
    );
  });
}

test("functions.ts expone assignUserRoleCallable", () => {
  assert.ok(
    /assignUserRoleCallable\s*=\s*httpsCallable/.test(functions) &&
      functions.includes("\"assignUserRole\""),
    "falta el callable assignUserRole en utils/functions.ts"
  );
});
