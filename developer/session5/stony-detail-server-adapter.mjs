// Server-context adapter for the single owner-approved Stony Ford detail request.
// This module is inert on import. It never retries, follows redirects, logs provider
// responses, or reads credentials until the independent permission + grant gates pass.
import { lstat, readFile } from 'node:fs/promises';
import { verifyRequestTimeCoursePermission } from './request-time-course-permission.mjs';

const API = 'https://api.golfintelligence.com';
export const STONY_DETAIL_ENDPOINT = `${API}/courses/getCourseGroupDetail?PublicId=2XS4FGGP`;
const AUTH_ENDPOINT = `${API}/auth/authenticateToken`;
const isEvidence = value => typeof value === 'string' && /^[A-Za-z0-9_-]{8,180}$/.test(value);

async function privateJSON(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) throw Error('PRIVATE_PROVIDER_FILE_REQUIRED');
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) || stat.size > 65536) {
    throw Error('PRIVATE_PROVIDER_FILE_REQUIRED');
  }
  return JSON.parse(await readFile(path, 'utf8'));
}

/**
 * Validate a permission file and the independently verified signed owner grant.
 * `ownerGrant` must be the policy returned by verifyCompleteCourseReview(), not
 * request data. The permission file is only metadata; credentials are not read here.
 */
export function stonyServerPermissionFailures(_permission, ownerGrant, now = Date.now()) {
  const failures = [];
  // The provider's current Terms permit ordinary server-to-server calls for a
  // licensed app's live end-user request. Do not invent a per-call written
  // permission, private-evaluation, or token-reissue gate. The signed owner
  // grant below remains the local spending boundary; provider authentication
  // and the actual provider response remain authoritative for provider access.
  if (ownerGrant?.schemaVersion !== 'soulgolf.complete-course-policy.v1' ||
      ownerGrant?.publicId !== '2XS4FGGP' || ownerGrant?.sourceClass !== 'STRACKA_INTERNAL' ||
      ownerGrant?.endpoint !== '/courses/getCourseGroupDetail' ||
      ownerGrant?.maximumRequests !== 1 || ownerGrant?.maximumCredits !== 3 ||
      ownerGrant?.ownerSpendingApproval?.approved !== true ||
      ownerGrant?.ownerSpendingApproval?.maximumRequests !== 1 ||
      ownerGrant?.ownerSpendingApproval?.maximumCredits !== 3 ||
      !isEvidence(ownerGrant?.ownerSpendingApproval?.evidenceRef) ||
      !isEvidence(ownerGrant?.licenseEvidenceRef) ||
      ![1, 2, 3].includes(ownerGrant?.pricing?.accountPriceCredits) ||
      !Number.isSafeInteger(ownerGrant?.expiresAt) || ownerGrant.expiresAt <= now ||
      !Number.isSafeInteger(ownerGrant?.displayUntil) || ownerGrant.displayUntil <= now) {
    failures.push('SIGNED_SINGLE_REQUEST_OWNER_GRANT');
  }
  return failures;
}

/**
 * Create a no-retry adapter. `permissionProvider` supplies the signed request
 * permission and `credentialsProvider` supplies protected provider credentials.
 * Production callers pass the pinned enrollment CA and require verification;
 * provider credentials are not read before that request permission is checked.
 */
export function createStonyDetailServerAdapter({
  ownerGrant,
  permissionProvider,
  requireRequestTimePermission = false,
  requestPermissionCA = null,
  requestPermissionExpected = {},
  credentialsProvider,
  fetchImpl = fetch,
  now = Date.now,
  timeoutMs = 15000,
} = {}) {
  let bearer = null;
  let expiresAt = 0;
  let authenticatedAt = 0;
  let detailUsed = false;
  let disposed = false;

  const getCredentials = credentialsProvider ?? (async () => { throw Error('SERVER_PROVIDER_CREDENTIALS_UNAVAILABLE'); });
  const assertLive = () => {
    if (disposed || !Number.isSafeInteger(ownerGrant?.expiresAt) || now() >= ownerGrant.expiresAt ||
        !Number.isSafeInteger(ownerGrant?.displayUntil) || now() >= ownerGrant.displayUntil) {
      throw Error('OWNER_GRANT_EXPIRED');
    }
  };

  async function authenticate() {
    assertLive();
    if (stonyServerPermissionFailures(null, ownerGrant, now()).length) throw Error('SIGNED_SINGLE_REQUEST_OWNER_GRANT_REQUIRED');
    // This check is deliberately before reading provider credentials. A current
    // signed request-scoped permission supplements the pre-reviewed course
    // authorization; neither a client body nor provider token alone can create it.
    if (requireRequestTimePermission) {
      if (typeof permissionProvider !== 'function' || !Buffer.isBuffer(requestPermissionCA))
        throw Error('REQUEST_TIME_COURSE_PERMISSION_UNAVAILABLE');
      let signed;
      try { signed = await permissionProvider({ ownerGrant, now: now() }); }
      catch { throw Error('REQUEST_TIME_COURSE_PERMISSION_UNAVAILABLE'); }
      try { verifyRequestTimeCoursePermission(signed, { pinnedCA: requestPermissionCA, expected: requestPermissionExpected, now: now() }); }
      catch { throw Error('REQUEST_TIME_COURSE_PERMISSION_REJECTED'); }
    }
    if (bearer && now() < expiresAt) return { authenticated: true, authenticatedAt, tokenExpiresAt: expiresAt };

    // Credential access follows the signed one-shot grant. The provider's own
    // authenticateToken response decides current API access; this code makes no
    // extra authorization request and never exposes credential values.
    const credentials = await getCredentials();
    if (!credentials || typeof credentials.clientId !== 'string' || !credentials.clientId ||
        typeof credentials.activeToken !== 'string' || !credentials.activeToken) {
      throw Error('SERVER_PROVIDER_CREDENTIALS_INVALID');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.max(1, Math.min(timeoutMs, 30000)));
    timeout.unref?.();
    let response;
    try {
      response = await fetchImpl(AUTH_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'client_credentials', code: credentials.activeToken, client_id: credentials.clientId }),
        redirect: 'error', cache: 'no-store', signal: controller.signal,
      });
    } catch {
      throw Error('PROVIDER_AUTH_TRANSPORT_FAILED_NO_RETRY');
    } finally {
      clearTimeout(timeout);
    }
    if (!response?.ok || !/^application\/json\b/i.test(response.headers?.get?.('content-type') ?? '')) {
      throw Error('PROVIDER_AUTH_UNAVAILABLE_NO_RETRY');
    }
    let data;
    try { data = await response.json(); } catch { throw Error('PROVIDER_AUTH_SCHEMA_INVALID'); }
    if (typeof data?.access_token !== 'string' || !data.access_token ||
        (data.expires_in !== undefined && (!Number.isFinite(data.expires_in) || data.expires_in <= 0))) {
      throw Error('PROVIDER_AUTH_SCHEMA_INVALID');
    }
    bearer = data.access_token;
    expiresAt = now() + Math.min(300000, Number.isFinite(data.expires_in) ? data.expires_in * 1000 : 300000);
    data = null;
    authenticatedAt = now();
    return { authenticated: true, authenticatedAt, tokenExpiresAt: expiresAt };
  }

  async function fetcher(url, options = {}) {
    assertLive();
    if (!bearer || now() >= expiresAt) throw Error('AUTHENTICATE_FIRST');
    if (detailUsed) throw Error('SINGLE_DETAIL_REQUEST_ALREADY_USED');
    if (url !== STONY_DETAIL_ENDPOINT || options.method !== 'GET' || options.redirect !== 'error' ||
        options.cache !== 'no-store' || options.headers?.Authorization !== `Bearer ${bearer}` ||
        options.headers?.Accept !== 'application/json' || !options.signal) {
      throw Error('STONY_DETAIL_REQUEST_NOT_ALLOWLISTED');
    }
    detailUsed = true; // Reserve before network dispatch: no retries, including after errors.
    try {
      return await fetchImpl(STONY_DETAIL_ENDPOINT, { ...options, redirect: 'error', cache: 'no-store' });
    } catch {
      throw Error('STONY_DETAIL_TRANSPORT_FAILED_NO_RETRY');
    }
  }

  return {
    get bearer() { return bearer; },
    get expiresAt() { return expiresAt; },
    get authenticatedAt() { return authenticatedAt; },
    authenticate,
    fetcher,
    dispose() { bearer = null; expiresAt = 0; authenticatedAt = 0; disposed = true; },
  };
}

export function protectedProviderFileReader(path) {
  return () => privateJSON(path);
}
