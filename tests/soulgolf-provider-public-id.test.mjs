import test from 'node:test';
import assert from 'node:assert/strict';
import { isProviderPublicId, verifyDeviceCacheReplacementSources, verifyDeviceCacheRegistrationSources } from '../supabase/functions/_shared/soulgolf-cache-binding-replacement.mjs';
import { fixtureForCacheBindingRegistration } from './support/soulgolf-cache-binding-registration-fixture.mjs';

test('provider PublicId accepts approved dynamic identity shapes, including colon-delimited IDs', () => {
  for (const value of ['2XS4FGGP', 'PROVIDER:course-2026', 'provider_course-layout-2', `x${'a'.repeat(149)}`]) {
    assert.equal(isProviderPublicId(value), true, value);
  }
});

test('provider PublicId rejects malformed or query-injected values', () => {
  for (const value of ['', 'contains space', 'course/path', 'x&member_id=eq.other', `x${'a'.repeat(150)}`, null, undefined]) {
    assert.equal(isProviderPublicId(value), false, String(value));
  }
});

test('signed source verifier rejects malformed PublicId before accepting any supplied context', () => {
  for (const publicId of ['', 'bad/value', 'x'.repeat(151)]) {
    assert.throws(() => verifyDeviceCacheReplacementSources({
      authenticatedMemberId: '71b11ff0-98a1-4150-8635-af480f17a307',
      installationScope: 'synthetic-install-1',
      publicId,
      now: Date.now(),
    }), /CACHE_REPLACEMENT_CONTEXT_INVALID/);
  }
});

test('registration verifier accepts a dynamic provider ID only when signed permission and acquisition agree', async () => {
  const publicId = 'PROVIDER:course-2026';
  const fixture = await fixtureForCacheBindingRegistration({ publicId });
  const verified = verifyDeviceCacheRegistrationSources(fixture.sourceInput);
  assert.equal(verified.publicId, publicId);
  assert.throws(() => verifyDeviceCacheRegistrationSources({ ...fixture.sourceInput, publicId: 'OTHER-COURSE' }));
});
