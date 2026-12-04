// Development-only route multiplexer for the phone course flow.
// The Development ingress mounts stable paths continuously. The handlers make
// member, device, source, recipient and spend decisions per request.
export const DEVELOPMENT_GOLF_ROUTES = Object.freeze({
  courseOnce: '/course-once',
  coursePolicy: '/session5/course-detail-policy',
  courseStatus: '/session5/course-detail-status',
  cacheAccess: '/session5/course-cache-access',
  watchDirectV3: '/session5/scorecard-watch-direct-v3',
});

const disabled = (res) => {
  res.writeHead(404, { 'Cache-Control': 'private, no-store, max-age=0' });
  res.end();
};

export function validateDevelopmentMemberGolfRuntime(config) {
  if (config === undefined || config === null) return false;
  if (config.schemaVersion === 'soulgolf.development-member-golf-service.v3') {
    if (config.environment !== 'development' || config.serviceAvailable !== true ||
        JSON.stringify(Object.keys(config).sort()) !== JSON.stringify(['environment','schemaVersion','serviceAvailable'].sort())) {
      throw Error('DEVELOPMENT_GOLF_SERVICE_CONFIG_INVALID');
    }
    return true;
  }
  if (config.schemaVersion !== 'soulgolf.development-member-golf-runtime.v2' ||
      config.environment !== 'development' || typeof config.enabled !== 'boolean' ||
      !config.routes || typeof config.routes !== 'object' || Array.isArray(config.routes) ||
      !['cacheAccess,courseOnce,courseStatus,directWatchV3','cacheAccess,courseOnce,coursePolicy,courseStatus,directWatchV3'].includes(Object.keys(config.routes).sort().join(',')) ||
      typeof config.routes.courseOnce !== 'boolean' ||
      (config.routes.coursePolicy!==undefined&&typeof config.routes.coursePolicy !== 'boolean') ||
      typeof config.routes.courseStatus !== 'boolean' ||
      typeof config.routes.cacheAccess !== 'boolean' ||
      typeof config.routes.directWatchV3 !== 'boolean') {
    throw Error('DEVELOPMENT_GOLF_RUNTIME_CONFIG_INVALID');
  }
  return true;
}

/** Route-only mux. Every exact Development endpoint stays mounted. Missing
 * endpoint dependencies return 503 for that request; unknown paths do not
 * reach another subsystem. */
export function createDevelopmentMemberGolfRouter({
  config,
  courseOnceHandler,
  coursePolicyHandler,
  courseStatusHandler,
  cacheAccessHandler,
  watchDirectV3Handler,
} = {}) {
  const enabled = validateDevelopmentMemberGolfRuntime(config);
  if (!enabled) return (_req, res) => disabled(res);
  const perRequestUnavailable = (res, code) => {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify({ available:false, error:code, providerRequests:0, paidRequestsAuthorized:0 }));
  };
  const methodNotAllowed = res => {
    res.writeHead(405, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify({ available:false, error:'METHOD_NOT_ALLOWED', providerRequests:0, paidRequestsAuthorized:0 }));
  };
  const handlers = new Map([
    [DEVELOPMENT_GOLF_ROUTES.courseOnce, [courseOnceHandler,'COURSE_ACQUISITION_HANDLER_UNAVAILABLE']],
    [DEVELOPMENT_GOLF_ROUTES.coursePolicy, [coursePolicyHandler,'COURSE_POLICY_HANDLER_UNAVAILABLE']],
    [DEVELOPMENT_GOLF_ROUTES.courseStatus, [courseStatusHandler,'COURSE_STATUS_HANDLER_UNAVAILABLE']],
    [DEVELOPMENT_GOLF_ROUTES.cacheAccess, [cacheAccessHandler,'COURSE_CACHE_ACCESS_HANDLER_UNAVAILABLE']],
    [DEVELOPMENT_GOLF_ROUTES.watchDirectV3, [watchDirectV3Handler,'WATCH_AUTHORIZATION_HANDLER_UNAVAILABLE']],
  ]);
  if (config.schemaVersion === 'soulgolf.development-member-golf-service.v3') {
    return (req,res)=>{
      if(!Object.values(DEVELOPMENT_GOLF_ROUTES).includes(req.url))return disabled(res);
      if(req.method!=='POST')return methodNotAllowed(res);
      const [handler,error]=handlers.get(req.url);
      return typeof handler==='function'?handler(req,res):perRequestUnavailable(res,error);
    };
  }
  return (req, res) => {
    if (!Object.values(DEVELOPMENT_GOLF_ROUTES).includes(req.url)) return disabled(res);
    if (req.method !== 'POST') return methodNotAllowed(res);
    const [handler,error]=handlers.get(req.url);
    return typeof handler==='function'?handler(req,res):perRequestUnavailable(res,error);
  };
}
