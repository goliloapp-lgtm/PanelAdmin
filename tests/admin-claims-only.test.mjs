/**
 * El acceso al panel se decide SÓLO por custom claims (auditoría 2026-12-22, punto 1).
 *
 * `hasDashboardAccess` caía a `getUserRole(uid)`, que leía `users/{uid}.role` en
 * Firestore: un campo de documento que no es el token podía abrir el panel. Ahora
 * `hasDashboardAccess`, `isUserAdmin` y `getUserRole` leen `admin`, `superAdmin`,
 * `dispatchWrite` (rol operaciones) y `supportRead` (atencion_cliente) del token,
 * y el archivo no importa `getDoc`/`doc` de Firestore.
 *
 *   node --test tests/admin-claims-only.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const adminCheckPath = resolve(ROOT, "src/utils/adminCheck.ts");

function source() {
  return readFileSync(adminCheckPath, "utf8");
}

test("adminCheck no lee documentos de usuarios como fallback de rol", () => {
  const src = source();
  assert.equal(/\bgetDoc\s*\(/.test(src), false);
  assert.equal(/\bdoc\s*\(\s*db\s*,\s*['"]users['"]/.test(src), false);
  assert.equal(/from ['"]firebase\/firestore['"]/.test(src), true);
  assert.equal(/\bdoc,\s*\n/.test(src), false);
});

test("hasDashboardAccess autoriza por claims admin, superAdmin, dispatchWrite y supportRead", () => {
  const src = source();
  const fn = src.slice(src.indexOf("export async function hasDashboardAccess"));
  assert.ok(fn.includes("claims.admin"));
  assert.ok(fn.includes("claims.superAdmin"));
  assert.ok(fn.includes("claims.dispatchWrite"));
  assert.ok(fn.includes("claims.supportRead"));
  assert.equal(/getUserRole\s*\(/.test(fn), false);
});

test("getUserRole resuelve el nombre desde los claims", () => {
  const src = source();
  const fn = src.slice(src.indexOf("async function readRoleFromClaims"));
  assert.ok(fn.includes("claims.dispatchWrite"));
  assert.ok(fn.includes("operaciones"));
  assert.ok(fn.includes("claims.supportRead"));
  assert.ok(fn.includes("atencion_cliente"));
  assert.equal(/\bgetDoc\s*\(/.test(fn), false);
});
