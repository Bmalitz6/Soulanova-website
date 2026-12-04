// Stable HTTPS hosting adapter for the metadata-only V3 authorization core.
// This is a handler factory, not a listener or deployment. It never handles
// licensed rows; those remain on the iPhone and move directly over WCSession.
import { createSoulGolfWatchDirectV3Issuer } from './soulgolf-watch-direct-v3-core.mjs';

export const WATCH_DIRECT_V3_HOSTED_PATH = '/session5/scorecard-watch-direct-v3';
const noStore = { 'Cache-Control':'private, no-store, max-age=0', 'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer', 'Content-Type':'application/json; charset=utf-8' };

function response(status, error) {
  return new Response(JSON.stringify({ available:false, error, providerRequests:0, paidRequestsAuthorized:0 }),
    { status, headers:noStore });
}

/**
 * Creates the exact Fetch handler suitable for mounting inside an existing
 * stable HTTPS Development gateway. The
 * default is disabled. Authentication, proof, trusted-context, source,
 * entitlement, expiry, and atomic replay checks remain in the shared V3 core.
 * No mTLS or Mac-local address is required on the HTTPS edge; the enrolled
 * Secure Enclave key proves possession at the application layer.
 */
export function createScorecardWatchDirectV3HostedHandler({ enabled=false, ...dependencies }={}) {
  if (enabled !== true) return async request => {
    const url = new URL(request.url);
    if (url.pathname !== WATCH_DIRECT_V3_HOSTED_PATH) return response(404, 'NOT_FOUND');
    return response(423, 'WATCH_V3_UNAVAILABLE');
  };
  const issuer = createSoulGolfWatchDirectV3Issuer({ enabled:true, ...dependencies });
  return async request => {
    const url = new URL(request.url);
    if (url.pathname !== WATCH_DIRECT_V3_HOSTED_PATH) return response(404, 'NOT_FOUND');
    if (request.method !== 'POST') return response(405, 'METHOD_NOT_ALLOWED');
    // Native application requests do not send Origin. Reject browser callers;
    // never add permissive CORS headers to this member/device authorization.
    if (request.headers.has('origin') || request.headers.has('sec-fetch-mode')) return response(403, 'NATIVE_CLIENT_REQUIRED');
    const result = await issuer(request);
    // The core already sets these; normalize them at the hosting boundary so
    // an adapter cannot accidentally introduce cacheable authorization data.
    for (const [name,value] of Object.entries(noStore)) result.headers.set(name,value);
    return result;
  };
}
