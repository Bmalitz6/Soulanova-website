import assert from 'node:assert/strict';
import test from 'node:test';
import assets from '../supabase/functions/membership-tai-chi-media/approved-assets.json' with {type:'json'};
import {createTaiChiHandler} from '../supabase/functions/membership-tai-chi-media/handler.mjs';
import {productionOrigin} from '../supabase/functions/_shared/production-member-access.mjs';

const memberId = '7027ead5-c8c6-42ec-8178-023737e815c2';
const opening = assets.find(asset => asset.assetId === 'tai-chi-opening-closing-bow');
const bucket = 'soulanova-paid-tai-chi';

function prepare({origin = productionOrigin, active = true, anonymous = false, publicBucket = false,
  returnedMember = memberId, expires = Date.now() + 3600000, wrongSigner = false, session = true, asset = opening} = {}) {
  const calls = [];
  const handler = createTaiChiHandler({
    origin, publishableKey:'production-publishable-test', serviceKey:'production-service-test', assets,
    fetcher:async (input, init) => {
      const url = new URL(input);
      assert.equal(url.origin,productionOrigin);
      calls.push(url.pathname);
      switch (url.pathname) {
        case '/auth/v1/user':
          assert.equal(init.headers.authorization,'Bearer fixture-session');
          return Response.json({id:memberId,is_anonymous:anonymous});
        case '/rest/v1/rpc/soulanova_get_my_all_access':
          assert.equal(init.headers.authorization,'Bearer fixture-session');
          assert.equal(init.body,'{}');
          return Response.json({schemaVersion:1,memberId:returnedMember,entitlementKey:'soulanova_all_access',
            active, accessUntil:active ? new Date(expires).toISOString() : null});
        case '/storage/v1/bucket/' + bucket:
          assert.equal(init.headers.apikey,'production-service-test');
          return Response.json({id:bucket,public:publicBucket});
        default:
          assert.equal(url.pathname,'/storage/v1/object/sign/' + bucket + '/' + opening.objectKey);
          assert.deepEqual(JSON.parse(init.body),{expiresIn:120});
          return Response.json({signedURL:wrongSigner ? 'https://other.example/video?token=unsafe' :
            '/object/sign/' + bucket + '/' + opening.objectKey + '?token=fixture-pass'});
      }
    }
  });
  const headers = session ? {authorization:'Bearer fixture-session'} : {};
  const response = handler(new Request(productionOrigin + '/functions/v1/membership-tai-chi-media',{
    headers, method:'POST', body:JSON.stringify({assetId:asset.assetId,kind:asset.kind})
  }));
  return {response,calls};
}

test('an active member receives a short-lived URL for the exact approved asset', async () => {
  const {response,calls} = prepare();
  const result = await response;
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'private, no-store');
  const data = await result.json();
  assert.equal(data.sha256,opening.sha256);
  assert.equal(new URL(data.url).origin,productionOrigin);
  assert.equal(calls.length,4);
});

test('expired, unpaid, cross-account and anonymous sessions cannot sign media', async () => {
  for (const [input, expected] of [
    [{active:false}, 403],
    [{expires:Date.now() - 1000}, 403],
    [{returnedMember:'another-member'}, 503],
    [{anonymous:true},401],
    [{session:false},401],
    [{origin:'https://rhkaerduobytsmezllpe.supabase.co'},503],
    [{asset:{...opening, assetId:'unapproved-video'}},404]
  ]) {
    const {response,calls} = prepare(input);
    assert.equal((await response).status,expected);
    assert.ok(!calls.some(path => path.startsWith('/storage/')));
  }
});

test('Production rejects a public bucket or a signed URL for another origin', async () => {
  for (const options of [{publicBucket:true},{wrongSigner:true}]) {
    const result = await prepare(options).response;
    assert.equal(result.status,503);
    assert.equal((await result.json()).error.code,'MEDIA_UNAVAILABLE');
  }
});
