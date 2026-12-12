import {X509Certificate} from 'node:crypto';

// Stable Development ingress route map for authenticated member course flow.
// Route registration is independent from the per-request authorization checks.
export const MEMBER_COURSE_PATHS = Object.freeze({
  courseOnce: '/course-once',
  memberCourseDiscoveryV2: '/v2/course-discovery',
  memberCourseOnceV2: '/v2/course-once',
  coursePolicy: '/session5/course-detail-policy',
  courseStatus: '/session5/course-detail-status',
  cacheAccess: '/session5/course-cache-access',
  directWatchV3: '/session5/scorecard-watch-direct-v3',
});

const ROUTE_KEYS = 'cacheAccess,courseOnce,courseStatus,directWatchV3';
export const MEMBER_COURSE_SERVICE_SCHEMA = 'soulgolf.development-member-golf-service.v3';
export const DEFAULT_MEMBER_COURSE_SERVICE = Object.freeze({
  schemaVersion: MEMBER_COURSE_SERVICE_SCHEMA,
  environment: 'development',
  serviceAvailable: true,
});

function serviceAvailable(config) {
  return config?.schemaVersion === MEMBER_COURSE_SERVICE_SCHEMA &&
    config.environment === 'development' && config.serviceAvailable === true &&
    JSON.stringify(Object.keys(config).sort()) === JSON.stringify(['environment','schemaVersion','serviceAvailable'].sort());
}

function legacyV2Descriptor(config) {
  if (!config || config.schemaVersion !== 'soulgolf.development-member-golf-runtime.v2' ||
      config.environment !== 'development' || typeof config.enabled !== 'boolean' ||
      !config.routes || typeof config.routes !== 'object' ||
      Array.isArray(config.routes) || Object.keys(config.routes).sort().join(',') !== ROUTE_KEYS ||
      Object.values(config.routes).some(value => typeof value !== 'boolean')) return false;
  return true;
}

function methodNotAllowed(res) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(405, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff' });
  res.end('{"available":false,"error":"METHOD_NOT_ALLOWED","providerRequests":0,"paidRequestsAuthorized":0}');
}

function unavailable(res) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Retry-After': '5' });
  res.end('{"available":false,"reason":"handler-unavailable","providerRequests":0,"paidRequestsAuthorized":0}');
}

/**
 * Routes only exact POST paths. Missing handler dependencies fail closed per
 * endpoint. A synthetic schema fixture may be explicitly passed through by the caller;
 * this mux never falls back to another provider or generic handler.
 */
export function createMemberCourseRouteMap({ config, courseOnceHandler, memberCourseDiscoveryV2Handler, memberCourseOnceV2Handler, coursePolicyHandler, courseStatusHandler, cacheAccessHandler,
  directWatchV3Handler } = {}) {
  // V3 separates service registration from request authorization. Exact paths
  // remain mounted for the lifetime of the service; each concrete handler
  // performs member/device/source/recipient checks when a request arrives.
  // Missing route-specific dependencies return a bounded 503 for that request
  // and cannot disable sibling services or prevent gateway startup.
  if (serviceAvailable(config) || legacyV2Descriptor(config)) {
    const handlers = new Map([
      [MEMBER_COURSE_PATHS.courseOnce, courseOnceHandler],
      [MEMBER_COURSE_PATHS.memberCourseDiscoveryV2, memberCourseDiscoveryV2Handler],
      [MEMBER_COURSE_PATHS.memberCourseOnceV2, memberCourseOnceV2Handler],
      [MEMBER_COURSE_PATHS.coursePolicy, coursePolicyHandler],
      [MEMBER_COURSE_PATHS.courseStatus, courseStatusHandler],
      [MEMBER_COURSE_PATHS.cacheAccess, cacheAccessHandler],
      [MEMBER_COURSE_PATHS.directWatchV3, directWatchV3Handler],
    ]);
    return (req, res) => {
      if (!Object.values(MEMBER_COURSE_PATHS).includes(req.url)) return false;
      if (req.method !== 'POST') return methodNotAllowed(res);
      const handler = handlers.get(req.url);
      return typeof handler === 'function' ? handler(req, res) : unavailable(res);
    };
  }

  return (req, res) => {
    if(req.url===MEMBER_COURSE_PATHS.memberCourseOnceV2||req.url===MEMBER_COURSE_PATHS.memberCourseDiscoveryV2){
      if(req.method!=='POST')return methodNotAllowed(res);
      return unavailable(res);
    }
    if (!Object.values(MEMBER_COURSE_PATHS).includes(req.url)) return false;
    if (req.method !== 'POST') return methodNotAllowed(res);
    return unavailable(res);
  };
}
/** Optional mTLS request on the stable HTTPS listener. Unknown/unapproved
 * clients can still use unrelated gateway routes; only course handlers accept
 * a socket when Node marks its client certificate authorized and matching. */
export function stableMemberClientTLSOptions(config, clientCAPEM, now = Date.now()) {
  if (serviceAvailable(config) || legacyV2Descriptor(config)) {
    if (typeof clientCAPEM !== 'string' || clientCAPEM.length > 65536) {
      // Keep the HTTPS service mounted during trusted-CA recovery. With no CA,
      // Node marks every peer certificate unauthorized and request handlers
      // fail closed individually; unrelated public routes remain available.
      return { requestCert: true, rejectUnauthorized: false };
    }
    let ca;
    try { ca = new X509Certificate(clientCAPEM); } catch { return { requestCert: true, rejectUnauthorized: false }; }
    if (!ca.ca || Date.parse(ca.validFrom) > now || Date.parse(ca.validTo) <= now) return { requestCert: true, rejectUnauthorized: false };
    return { requestCert: true, rejectUnauthorized: false, ca: clientCAPEM };
  }
  return {};
}
