import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { Readable } from 'node:stream';
import { signedMetadata } from './development-enrollment-v2.mjs';
import { verifyMemberCourseDiscoveryReceiptV2 } from './member-course-discovery-v2.mjs';
import { createAtomicMemberSearchLimiter, prepareMemberCourseDiscoveryV2Runtime } from './member-course-discovery-runtime.mjs';

const member = '11111111-1111-4111-8111-111111111111';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'member-discovery-runtime-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'provider'), { mode: 0o700 });
  await writeFile(join(root, 'provider', 'credentials.json'), JSON.stringify({ clientId: 'SYNTHETIC', activeToken: 'SYNTHETIC' }), { mode: 0o600 });
  const keyPath = join(root, 'ca.key'), certPath = join(root, 'ca.pem');
  execFileSync('/usr/bin/openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256',
    '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '2', '-subj', '/CN=Synthetic Discovery CA',
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,digitalSignature'], { stdio: 'ignore' });
  const privateKey = createPrivateKey(await readFile(keyPath));
  const ca = new X509Certificate(await readFile(certPath));
  const now = 1_800_000_000_000;
  return { root, privateKey, caDER: ca.raw, now };
}

function response() {
  return { statusCode: 0, headers: {}, body: '', writeHead(status, headers) { this.statusCode = status; this.headers = headers; },
    end(body) { this.body = body; this.writableEnded = true; } };
}

test('member discovery runtime mounts signed Monroe identity search with protected credentials and no detail call', async t => {
  const f = await fixture(t); let authCalls = 0, searchCalls = 0;
  const runtime = await prepareMemberCourseDiscoveryV2Runtime({ developmentProjectRef: 'rhkaerduobytsmezllpe', directory: f.root }, {
    verifyMember: async token => token === 'synthetic.jwt' ? { id: member } : null,
    resolveEntitlement: async id => ({ active: id === member, memberScope: id, revision: 4, accessUntil: f.now + 60_000 }),
    signMetadata: payload => signedMetadata(payload, f.privateKey), pinnedCA: f.caDER, now: () => f.now,
    fetcher: async (url, options) => {
      if (url.endsWith('/auth/authenticateToken')) { authCalls++; return new Response(JSON.stringify({ access_token: 'SYNTHETIC-BEARER' }), { status: 200 }); }
      searchCalls++;
      assert.equal(url, 'https://api.golfintelligence.com/courses/searchCourseGroups');
      assert.equal(options.method, 'POST');
      return new Response(JSON.stringify({ data: [{ publicId: '2UF4MD8X', name: 'Monroe Country Club',
        facility: { address: { city: 'Monroe', region: 'NY', postalCode: '10950', countryCode: 'US' } }, isActive: true }] }), { status: 200 });
    },
  });
  assert.equal(runtime.ready, true); assert.equal(runtime.providerRequestsOnStartup, 0);
  const req = Readable.from([JSON.stringify({ name: 'Monroe Country Club', city: 'Monroe', regionCode: 'NY', countryCode: 'US', postalCode: '10950' })]);
  req.method = 'POST'; req.url = '/v2/course-discovery'; req.headers = { authorization: 'Bearer synthetic.jwt' };
  const res = response(); await runtime.handler(req, res);
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.suggestedPublicId, '2UF4MD8X');
  assert.equal(body.candidates.length, 1);
  assert.deepEqual(verifyMemberCourseDiscoveryReceiptV2(body.discoveryReceipt,
    { pinnedCA: f.caDER, memberId: member, now: f.now }).candidates[0].publicId, '2UF4MD8X');
  assert.equal(authCalls, 1); assert.equal(searchCalls, 1);
  assert.equal(runtime.providerRequestsOnStartup, 0);
  const cred = await stat(join(f.root, 'provider', 'credentials.json'));
  assert.equal(cred.mode & 0o077, 0);
  const ledger = join(f.root, 'member-search-rate'), entries = await readdir(ledger);
  assert.equal(entries.length, 1);
  const ledgerText = await readFile(join(ledger, entries[0]), 'utf8');
  assert.doesNotMatch(ledgerText, /11111111|Monroe|SYNTHETIC|2UF4MD8X/);
});

test('member search reservation is cross-process atomic and rejects a second query in the same 15-second window', async t => {
  const f = await fixture(t);
  let at = f.now;
  const limiter = createAtomicMemberSearchLimiter(join(f.root, 'rate'), { now: () => at });
  const input = { memberId: member, querySHA256: 'a'.repeat(64), at: f.now };
  const results = await Promise.all(Array.from({ length: 12 }, () => limiter.reserveSearch(input)));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await limiter.reserveSearch({ ...input, querySHA256: 'b'.repeat(64) }), false);
  at += 15_000;
  assert.equal(await limiter.reserveSearch({ ...input, at, querySHA256: 'b'.repeat(64) }), true);
});
