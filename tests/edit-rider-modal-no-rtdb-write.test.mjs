/**
 * El guardado de «Editar Conductor» no escribe RTDB `conductores_activos/{driverId}`.
 *
 * Esa escritura era el primer paso de `EditRiderModal.handleUpdate` y la regla RTDB
 * sólo admite al propio conductor (`auth.uid === $conductorId`), así que cualquier
 * admin editando a otro recibía `PERMISSION_DENIED: Permission denied` antes de
 * llegar a Firestore. El perfil se guarda en `drivers/{uid}` (y `users/{uid}` para
 * el nombre); la presencia la mantienen `setDriverAvailability` y la app del conductor.
 *
 *   node --test tests/edit-rider-modal-no-rtdb-write.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const modalPath = resolve(
  ROOT,
  "src/app/(DashboardLayout)/(Conductores)/_components/EditRiderModal.tsx"
);
const riderUtilPath = resolve(ROOT, "src/utils/rider.ts");

test("Editar Conductor guarda sólo en Firestore y no toca conductores_activos", () => {
  const modal = readFileSync(modalPath, "utf8");
  assert.equal(/\bupdateRider\s*\(/.test(modal), false);
  assert.equal(modal.includes("conductores_activos"), false);
  assert.ok(modal.includes("updateDriver(rider.driverId"));
  assert.ok(modal.includes("updateUser(rider.userId"));
  assert.ok(modal.includes("deactivateDriverCallable"));
});

test("utils/rider.ts no expone un escritor RTDB de presencia para el panel", () => {
  const riderUtil = readFileSync(riderUtilPath, "utf8");
  assert.equal(/export\s+async\s+function\s+updateRider\b/.test(riderUtil), false);
  assert.ok(/export\s+async\s+function\s+deleteRider\b/.test(riderUtil));
});
