// ============================================================
// SWA Authentication Service
// Reads the signed-in user from Azure Static Web Apps' built-in
// /.auth/me endpoint.
//
// /.auth/me response shape (SWA runtime):
//   { clientPrincipal: SwaClientPrincipal | null }
//
// /.auth/me behaviour by environment:
//   Deployed SWA, logged in   → 200 { clientPrincipal: { ... } }
//   Deployed SWA, NOT logged in → 200 { clientPrincipal: null }
//   Vite dev server            → 404  (endpoint does not exist)
// ============================================================

interface SwaClaim {
  typ: string;
  val: string;
}

interface SwaClientPrincipal {
  identityProvider: string;
  /** SWA-internal hashed user ID — NOT the raw AAD Object ID */
  userId: string;
  /** UPN / email of the signed-in user */
  userDetails: string;
  userRoles: string[];
  claims?: SwaClaim[];
}

interface SwaAuthMeResponse {
  clientPrincipal: SwaClientPrincipal | null;
}

export interface AuthUser {
  /** AAD Object ID — forwarded to the Azure Function as MSCRMCallerID. */
  oid: string;
  /** Display name extracted from AAD token claims. */
  name: string;
  /** UPN / email from the SWA client principal. */
  email: string;
}

/**
 * 'authenticated'  — on SWA, user is signed in
 * 'unauthenticated' — on SWA, user is NOT signed in (redirect to login)
 * 'local-dev'       — /.auth/me endpoint not found (Vite dev server)
 * 'wrong-tenant'    — signed in but from a different AAD tenant
 */
export type AuthStatus = 'authenticated' | 'unauthenticated' | 'local-dev' | 'wrong-tenant';

/** AAD tenant that is allowed to access this app. */
const ALLOWED_TENANT = (import.meta.env.VITE_AAD_TENANT_ID as string | undefined) ?? '';

interface AuthResult {
  status: AuthStatus;
  user: AuthUser | null;
}

let _cachedResult: AuthResult | undefined = undefined;

/**
 * Checks the SWA auth endpoint and returns the auth status + user.
 * Result is cached for the lifetime of the page; call clearAuthCache()
 * to force a re-fetch (e.g. after logout).
 */
export async function checkAuth(): Promise<AuthResult> {
  if (_cachedResult !== undefined) return _cachedResult;

  try {
    const res = await fetch('/.auth/me');

    // 404 → running on Vite dev server; auth not applicable
    if (res.status === 404) {
      _cachedResult = { status: 'local-dev', user: null };
      return _cachedResult;
    }

    if (!res.ok) {
      // Unexpected error — treat as local-dev to avoid blocking dev work
      _cachedResult = { status: 'local-dev', user: null };
      return _cachedResult;
    }

    const data = (await res.json()) as SwaAuthMeResponse;

    // 200 with null clientPrincipal → on SWA but not logged in
    if (!data.clientPrincipal) {
      _cachedResult = { status: 'unauthenticated', user: null };
      return _cachedResult;
    }

    const p = data.clientPrincipal;
    const claims = p.claims ?? [];

    // AAD Object ID — only use real claim values, never the SWA hashed userId
    // (p.userId is a cryptographic hash, NOT the AAD OID — useless for Dataverse MSCRMCallerID)
    const oid =
      claims.find((c) => c.typ === 'http://schemas.microsoft.com/identity/claims/objectidentifier')?.val ??
      claims.find((c) => c.typ === 'oid')?.val ??
      '';

    // Display name — try common claim types in order of preference
    const name =
      claims.find((c) => c.typ === 'name')?.val ??
      claims.find((c) => c.typ === 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name')?.val ??
      claims.find((c) => c.typ === 'preferred_username')?.val ??
      p.userDetails ??
      'Unknown User';

    const email = p.userDetails ?? '';

    // Tenant check — reject tokens issued by a different AAD tenant.
    if (ALLOWED_TENANT) {
      const tid =
        claims.find((c) => c.typ === 'tid')?.val ??
        claims.find((c) => c.typ === 'http://schemas.microsoft.com/identity/claims/tenantid')?.val;
      if (tid && tid !== ALLOWED_TENANT) {
        _cachedResult = { status: 'wrong-tenant', user: null };
        return _cachedResult;
      }
    }

    _cachedResult = { status: 'authenticated', user: { oid, name, email } };
    return _cachedResult;
  } catch {
    // Network error — treat as local-dev
    _cachedResult = { status: 'local-dev', user: null };
    return _cachedResult;
  }
}

/**
 * Convenience wrapper — returns the AuthUser or null.
 * Retains backward compatibility with Header.tsx usage.
 */
export async function getAuthUser(): Promise<AuthUser | null> {
  const { user } = await checkAuth();
  return user;
}

/** Force a fresh fetch on the next call to checkAuth() / getAuthUser(). */
export function clearAuthCache(): void {
  _cachedResult = undefined;
}
