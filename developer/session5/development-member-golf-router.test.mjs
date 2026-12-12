import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDevelopmentMemberGolfRouter,
  DEVELOPMENT_GOLF_ROUTES,
  validateDevelopmentMemberGolfRuntime,
} from './development-member-golf-router.mjs';

function response() {
  return {
    status: null,
    headers: null,
    ended: false,
    writeHead(status, headers) { this.status = status; this.headers = headers; return this; },
    end(body='') { this.body = String(body); this.ended = true; },
  };
}

const baseConfig = Object.freeze({
  schemaVersion: 'soulgolf.development-member-golf-runtime.v2',
  environment: 'development',
  enabled: true,
  routes: Object.freeze({ courseOnce: true, courseStatus: true, cacheAccess: true, directWatchV3: false }),
});
const handler = name => (_req, res) => { res.handledBy = name; };

test('combined Development runtime is default-off and unknown routes stay closed', () => {
  assert.equal(validateDevelopmentMemberGolfRuntime(undefined), false);
  const router = createDevelopmentMemberGolfRouter({});
  const res = response();
  router({ method: 'POST', url: DEVELOPMENT_GOLF_ROUTES.courseOnce }, res);
  assert.equal(res.status, 404);
  assert.equal(res.headers['Cache-Control'], 'private, no-store, max-age=0');
});

test('legacy disabled route booleans do not unmount exact member service endpoints', () => {
  const router = createDevelopmentMemberGolfRouter({ config: baseConfig,
    courseOnceHandler: handler('course'), courseStatusHandler: handler('status'), cacheAccessHandler: handler('cache') });
  for (const [url, expected] of [[DEVELOPMENT_GOLF_ROUTES.courseOnce, 'course'],
    [DEVELOPMENT_GOLF_ROUTES.courseStatus, 'status'],
    [DEVELOPMENT_GOLF_ROUTES.cacheAccess, 'cache']]) {
    const res = response(); router({ method: 'POST', url }, res); assert.equal(res.handledBy, expected);
  }
  let res = response(); router({ method: 'GET', url: DEVELOPMENT_GOLF_ROUTES.courseOnce }, res); assert.equal(res.status, 405);
  res = response(); router({ method: 'POST', url: DEVELOPMENT_GOLF_ROUTES.watchDirectV3 }, res); assert.equal(res.status, 503);
  res = response(); router({ method: 'POST', url: '/course-once/extra' }, res); assert.equal(res.status, 404);
});

test('all endpoint paths remain mounted when legacy booleans are false; unavailable handler is isolated', () => {
  const config={...baseConfig,routes:{courseOnce:true,courseStatus:true,cacheAccess:false,directWatchV3:false}};
  const router=createDevelopmentMemberGolfRouter({config,courseOnceHandler:handler('course'),courseStatusHandler:handler('status')});
  for(const [url,expected] of [[DEVELOPMENT_GOLF_ROUTES.courseOnce,'course'],[DEVELOPMENT_GOLF_ROUTES.courseStatus,'status']]){
    const res=response();router({method:'POST',url},res);assert.equal(res.handledBy,expected);
  }
  for(const url of [DEVELOPMENT_GOLF_ROUTES.cacheAccess,DEVELOPMENT_GOLF_ROUTES.watchDirectV3]){
    const res=response();router({method:'POST',url},res);assert.equal(res.status,503);
    assert.equal(JSON.parse(res.body).providerRequests,0);
  }
});

test('direct Watch V3 uses the same continuously mounted path and dispatches when its handler is ready', () => {
  const config={...baseConfig,enabled:false,routes:{courseOnce:false,courseStatus:false,cacheAccess:false,directWatchV3:false}};
  const unavailable=createDevelopmentMemberGolfRouter({config});
  const unavailableResponse=response();unavailable({method:'POST',url:DEVELOPMENT_GOLF_ROUTES.watchDirectV3},unavailableResponse);
  assert.equal(unavailableResponse.status,503);
  const router = createDevelopmentMemberGolfRouter({ config: {
    ...baseConfig, enabled:false, routes: { courseOnce:false,courseStatus:false,cacheAccess:false,directWatchV3:false },
  }, courseOnceHandler: handler('course'), courseStatusHandler: handler('status'), cacheAccessHandler: handler('cache'),
  watchDirectV3Handler: handler('watch-v3') });
  const res = response(); router({ method: 'POST', url: DEVELOPMENT_GOLF_ROUTES.watchDirectV3 }, res);
  assert.equal(res.handledBy, 'watch-v3');
});

test('runtime rejects non-Development, the obsolete v1 double-gate schema and extra routes', () => {
  for (const config of [
    { ...baseConfig, environment: 'production' },
    { ...baseConfig, schemaVersion: 'soulgolf.development-member-golf-runtime.v1' },
    { ...baseConfig, routes: { ...baseConfig.routes, extra: true } },
  ]) assert.throws(() => validateDevelopmentMemberGolfRuntime(config), /DEVELOPMENT_GOLF_RUNTIME_CONFIG_INVALID/);
  assert.equal(validateDevelopmentMemberGolfRuntime({...baseConfig,enabled:false,routes:{courseOnce:false,courseStatus:false,cacheAccess:false,directWatchV3:false}}),true);
});

test('V3 service descriptor continuously mounts routes independently from handler authorization',()=>{
 const config={schemaVersion:'soulgolf.development-member-golf-service.v3',environment:'development',serviceAvailable:true};
 const authorized=handler('authorized');
 const router=createDevelopmentMemberGolfRouter({config,courseOnceHandler:authorized});
 const result=response();router({method:'POST',url:DEVELOPMENT_GOLF_ROUTES.courseOnce},result);assert.equal(result.handledBy,'authorized');
 const other=response();router({method:'POST',url:DEVELOPMENT_GOLF_ROUTES.cacheAccess},other);assert.equal(other.status,503);
});
