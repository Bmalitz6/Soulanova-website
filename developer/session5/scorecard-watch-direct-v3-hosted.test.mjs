import test from 'node:test';
import assert from 'node:assert/strict';
import { createScorecardWatchDirectV3HostedHandler, WATCH_DIRECT_V3_HOSTED_PATH } from './scorecard-watch-direct-v3-hosted.mjs';

const url = `https://rhkaerduobytsmezllpe.supabase.co${WATCH_DIRECT_V3_HOSTED_PATH}`;

test('hosted route defaults disabled and is non-cacheable', async () => {
  const handler = createScorecardWatchDirectV3HostedHandler();
  const result = await handler(new Request(url, { method:'POST' }));
  assert.equal(result.status, 423);
  assert.equal(result.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.deepEqual(await result.json(), { available:false, error:'WATCH_V3_UNAVAILABLE', providerRequests:0, paidRequestsAuthorized:0 });
});

test('hosted route rejects wrong path, methods, and browser-origin calls before core access', async () => {
  let reads = 0;
  const handler = createScorecardWatchDirectV3HostedHandler({ enabled:true,
    verifyMember:async()=>{ reads++; return null; } });
  assert.equal((await handler(new Request('https://example.test/not-the-route',{method:'POST'}))).status,404);
  assert.equal((await handler(new Request(url,{method:'GET'}))).status,405);
  assert.equal((await handler(new Request(url,{method:'POST',headers:{Origin:'https://attacker.test'}}))).status,403);
  assert.equal(reads,0);
});

test('hosted route delegates bearer authentication and keeps error responses no-store', async () => {
  const handler = createScorecardWatchDirectV3HostedHandler({ enabled:true,
    verifyMember:async()=>null, loadTrustedContext:async()=>null,
    verifySourceEnvelopes:async()=>null, sequenceStore:{reserve:async()=>0,finalize:async()=>false,consume:async()=>false},
    signMetadata:async()=>{throw Error('not reached');}, verifyChallenge:async()=>null });
  const result = await handler(new Request(url,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}));
  assert.equal(result.status,401);
  assert.equal(result.headers.get('cache-control'),'private, no-store, max-age=0');
  assert.equal((await result.json()).error,'AUTH_REQUIRED');
});
