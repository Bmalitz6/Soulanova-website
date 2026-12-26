import assert from 'node:assert/strict';
import test from 'node:test';
import {bucket, contentOrigin, createGolfCoreBetaHandler, golfCoreBetaStore} from '../supabase/functions/soulgolf-golfcore-beta/handler.mjs';
import {productionOrigin} from '../supabase/functions/_shared/production-member-access.mjs';

const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const memberId = '12345678-1234-4234-8234-123456789abc';
const requestedCard = {schema: 'soulgolf-golfcore-scorecard-v1', id, provider: 'GolfCore'};
const post = (courseId, authorization) => new Request(contentOrigin + '/functions/v1/soulgolf-golfcore-beta', {
  method: 'POST', headers: authorization ? {Authorization: authorization} : {}, body: JSON.stringify({courseId}),
});

test('the beta only resolves a single exact course for an entitled Production member', async () => {
  let active = false;
  const reads = [];
  const handler = createGolfCoreBetaHandler({
    origin: contentOrigin,
    productionPublicKey: 'test-only',
    readCard: async courseId => { reads.push(courseId); return courseId === id ? requestedCard : null; },
    memberFetch: async (url, init) => {
      assert.equal(init.headers.authorization, 'Bearer test-member-token');
      if (url === productionOrigin + '/auth/v1/user') return Response.json({id: memberId, is_anonymous: false});
      assert.equal(url, productionOrigin + '/rest/v1/rpc/soulanova_get_my_all_access');
      return Response.json({schemaVersion: 1, memberId, entitlementKey: 'soulanova_all_access',
        active, accessUntil: new Date(Date.now() + 60_000).toISOString()});
    },
  });
  assert.equal((await handler(post(id))).status, 401);
  const auth = 'Bearer test-member-token';
  assert.equal((await handler(post(id, auth))).status, 403);
  active = true;
  assert.equal((await handler(post([id], auth))).status, 400);
  assert.deepEqual(reads, []);
  const response = await handler(post(id, auth));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await response.json(), requestedCard);
  const missing = 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee';
  assert.equal((await handler(post(missing, auth))).status, 404);
  assert.deepEqual(reads, [id, missing]);
});

test('the private store reads a manifest and a bounded shard, returning one card', async () => {
  const revision = 'b'.repeat(64), paths = [];
  const other = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const store = golfCoreBetaStore({
    origin: contentOrigin, serviceRoleKey: 'test-only',
    fetcher: async (url, init) => {
      assert.equal(init.headers.authorization, 'Bearer test-only');
      const prefix = contentOrigin + '/storage/v1/object/authenticated/' + bucket + '/';
      assert.ok(url.startsWith(prefix));
      paths.push(url.slice(prefix.length));
      return Response.json(url.endsWith('current.json') ? {schemaVersion: 1, revision}
        : {[id]: requestedCard, [other]: {...requestedCard, id: other}});
    },
  });
  assert.deepEqual(await store(id), requestedCard);
  assert.deepEqual(paths, ['current.json', revision + '/a.json']);
});
