import {
  getFirestore,
  collection,
  query,
  where,
  getDocs,
  QueryConstraint,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { firebaseApp } from './firebase';

const db = getFirestore(firebaseApp);

export interface SessionClaims {
  admin: boolean;
  superAdmin: boolean;
  countryIds: string[];
  companyId: string | null;
  companyRole: 'company_admin' | 'operator' | 'analyst' | null;
  dispatchWrite: boolean;
  supportRead: boolean;
  role?: string | null;
}

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: 'Administrador General',
  operaciones: 'Operaciones y Despacho',
  atencion_cliente: 'Atención al Cliente',
};

/**
 * Reads custom claims from the current Firebase Auth token (CF-04, CF-20).
 * Defaults countryIds to ['sv'] when empty so queries are always country-scoped (CF-05).
 */
export async function getSessionClaims(forceRefresh = false): Promise<SessionClaims> {
  try {
    const auth = getAuth(firebaseApp);
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return {
        admin: false,
        superAdmin: false,
        countryIds: ['sv'],
        companyId: null,
        companyRole: null,
        dispatchWrite: false,
        supportRead: false,
        role: null,
      };
    }

    let tokenResult = await currentUser.getIdTokenResult(forceRefresh);
    let claims = tokenResult.claims || {};

    // CF-05: Si el token en caché no tiene 'sv' o superAdmin, forzar refresco con el servidor
    if (!claims.superAdmin && (!Array.isArray(claims.countryIds) || !claims.countryIds.includes('sv'))) {
      try {
        tokenResult = await currentUser.getIdTokenResult(true);
        claims = tokenResult.claims || {};
      } catch (e) {
        // Fallback silencioso si no hay conexión
      }
    }

    const rawCountries = Array.isArray(claims.countryIds)
      ? (claims.countryIds as string[]).filter((c) => typeof c === 'string' && c.trim().length > 0)
      : [];

    const isSuper = Boolean(claims.superAdmin);
    const countries = isSuper
      ? Array.from(new Set(['sv', 've', 'us', ...rawCountries]))
      : Array.from(new Set(['sv', ...rawCountries]));

    return {
      admin: Boolean(claims.admin),
      superAdmin: isSuper,
      countryIds: countries,
      companyId: typeof claims.companyId === 'string' ? claims.companyId : null,
      companyRole:
        claims.companyRole === 'company_admin' ||
        claims.companyRole === 'operator' ||
        claims.companyRole === 'analyst'
          ? claims.companyRole
          : null,
      dispatchWrite: Boolean(claims.dispatchWrite),
      supportRead: Boolean(claims.supportRead),
      role: typeof claims.role === 'string' ? claims.role : null,
    };
  } catch (error) {
    console.warn('Error reading session claims, using default country scope [sv]:', error);
    return {
      admin: false,
      superAdmin: false,
      countryIds: ['sv'],
      companyId: null,
      companyRole: null,
      dispatchWrite: false,
      supportRead: false,
      role: null,
    };
  }
}

/**
 * Executes country-scoped Firestore queries by iterating over each country in the admin's
 * custom claim `countryIds` (or a single `selectedCountry`) and merging results client-side (CF-05).
 */
export async function queryScopedCollection<T = Record<string, any>>(
  collectionName: string,
  extraConstraints: QueryConstraint[] = [],
  selectedCountry?: string
): Promise<Array<T & { id: string }>> {
  const claims = await getSessionClaims(false);
  const countries = selectedCountry
    ? [selectedCountry]
    : claims.countryIds.length > 0
      ? claims.countryIds
      : ['sv'];

  const snaps = await Promise.all(
    countries.map(async (cc) => {
      try {
        return await getDocs(
          query(collection(db, collectionName), where('countryId', '==', cc), ...extraConstraints)
        );
      } catch (err: any) {
        console.warn(
          `[queryScopedCollection] Scope query for ${collectionName} in ${cc} skipped or denied:`,
          err?.code || err?.message
        );
        return { docs: [] };
      }
    })
  );

  const byId = new Map<string, T & { id: string }>();
  for (const snap of snaps) {
    snap.docs.forEach((docSnap) => {
      byId.set(docSnap.id, { id: docSnap.id, ...(docSnap.data() as T) });
    });
  }
  return Array.from(byId.values());
}

/**
 * Checks if the user with the given UID has an 'admin' role.
 * CF-04: Checks custom claims exclusively. Does not read roles/{roleId} which requires admin privilege.
 */
export async function isUserAdmin(uid: string): Promise<boolean> {
  try {
    const claims = await getSessionClaims(false);
    return Boolean(claims.admin || claims.superAdmin);
  } catch (error) {
    console.error('Error verifying admin status:', error);
    return false;
  }
}

/**
 * Reads the user's role name from custom claims only (CF-04).
 *
 * The claims are the single source of truth: `admin` (role admin), `superAdmin`,
 * `dispatchWrite` (role operaciones) and `supportRead` (platform scope, which is
 * what atencion_cliente holds). The `users/{uid}.role` document is never read as
 * a fallback: a document field that is not the token must not grant dashboard
 * access. Keep this function's signature so existing callers do not change.
 */
async function readRoleFromClaims(): Promise<{ name: string; description: string } | null> {
  try {
    const claims = await getSessionClaims(false);
    if (claims.superAdmin) {
      return { name: 'superAdmin', description: 'Super Administrador' };
    }
    if (claims.admin) {
      return { name: 'admin', description: ROLE_DESCRIPTIONS.admin };
    }
    if (claims.role && ['operaciones', 'atencion_cliente'].includes(claims.role.toLowerCase())) {
      const normalized = claims.role.toLowerCase();
      return { name: normalized, description: ROLE_DESCRIPTIONS[normalized] || normalized };
    }
    if (claims.dispatchWrite) {
      return { name: 'operaciones', description: ROLE_DESCRIPTIONS.operaciones };
    }
    if (claims.supportRead) {
      return { name: 'atencion_cliente', description: ROLE_DESCRIPTIONS.atencion_cliente };
    }
    return null;
  } catch (error) {
    console.error('Error reading user role from claims:', error);
    return null;
  }
}

/**
 * Retrieves the user's role name and description from custom claims only (CF-04, CF-09).
 * JSDoc kept for callers: the uid is part of the signature but is not used to read any document.
 *
 * @param {string} uid The user id (kept for signature compatibility; unused).
 * @return {Promise<{ name: string; description: string } | null>} The role from claims, or null.
 */
export async function getUserRole(uid: string): Promise<{ name: string; description: string } | null> {
  void uid;
  return readRoleFromClaims();
}

/**
 * Checks if the user is authorized to access the dashboard, from custom claims only.
 * CF-04: Authorized claims are `admin == true`, `superAdmin == true`,
 * `dispatchWrite == true` (operaciones) or `supportRead == true` (atencion_cliente).
 * No Firestore document is read as a fallback.
 *
 * @param {string} uid The user id (kept for signature compatibility; unused).
 * @return {Promise<boolean>} True when the token grants dashboard access.
 */
export async function hasDashboardAccess(uid: string): Promise<boolean> {
  try {
    void uid;
    const claims = await getSessionClaims(false);
    if (claims.admin || claims.superAdmin || claims.dispatchWrite || claims.supportRead) {
      return true;
    }
    return Boolean(claims.role && ['operaciones', 'atencion_cliente'].includes(claims.role.toLowerCase()));
  } catch (error) {
    console.error('Error verifying dashboard access:', error);
    return false;
  }
}

