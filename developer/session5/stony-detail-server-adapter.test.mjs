import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {X509Certificate} from 'node:crypto';
import { createStonyDetailServerAdapter, STONY_DETAIL_ENDPOINT, stonyServerPermissionFailures } from './stony-detail-server-adapter.mjs';
import {signedMetadata} from './development-enrollment-v2.mjs';

const now = 1_800_000_000_000;
const ownerGrant = () => ({
  schemaVersion: 'soulgolf.complete-course-policy.v1',
  publicId: '2XS4FGGP', sourceClass: 'STRACKA_INTERNAL', endpoint: '/courses/getCourseGroupDetail',
  maximumRequests: 1, maximumCredits: 3,
  ownerSpendingApproval: { approved: true, evidenceRef: 'OWNER-GRANT-2026', maximumRequests: 1, maximumCredits: 3 },
  licenseEvidenceRef: 'WRITTEN-PROVIDER-2026', pricing: { accountPriceCredits: 3 },
  expiresAt: now + 60_000, displayUntil: now + 60_000,
});
const permission = () => ({
  developerServerCalls: true, privateDevelopmentApproved: true, tokenReissued: true,
  writtenProviderPermission: 'Synthetic written permission fixture; no provider rights implied.', noAITransfer: true,
});
const response = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { 'content-type': 'application/json' },
});

test('accepts the exact Stony Ford detail endpoint once with redirects disabled and no retry', async () => {
  const calls = [];
  const adapter = createStonyDetailServerAdapter({
    ownerGrant: ownerGrant(), now: () => now,
    permissionProvider: async () => permission(),
    credentialsProvider: async () => ({ clientId: 'synthetic-client', activeToken: 'synthetic-token' }),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/auth/authenticateToken')) return response({ access_token: 'synthetic-bearer', expires_in: 60 });
      return response({ synthetic: true });
    },
  });
  await adapter.authenticate();
  const controller = new AbortController();
  const detailOptions = {
    method: 'GET', redirect: 'error', cache: 'no-store', signal: controller.signal,
    headers: { Authorization: 'Bearer synthetic-bearer', Accept: 'application/json' },
  };
  const result = await adapter.fetcher(STONY_DETAIL_ENDPOINT, detailOptions);
  assert.equal(result.status, 200);
  assert.equal(calls.length, 2, 'one auth request and one detail request only');
  assert.equal(calls[0].options.redirect, 'error', 'authentication redirects are rejected');
  assert.equal(calls[1].url, 'https://api.golfintelligence.com/courses/getCourseGroupDetail?PublicId=2XS4FGGP');
  assert.equal(calls[1].options.redirect, 'error');
  assert.equal(calls[1].options.cache, 'no-store');
  await assert.rejects(adapter.fetcher(STONY_DETAIL_ENDPOINT, detailOptions), /SINGLE_DETAIL_REQUEST_ALREADY_USED/);
  assert.equal(calls.length, 2, 'no retry or second detail dispatch');
  adapter.dispose();
  assert.equal(adapter.bearer, null);
});

test('rejects unallowlisted detail URL before network dispatch', async () => {
  let calls = 0;
  const adapter = createStonyDetailServerAdapter({
    ownerGrant: ownerGrant(), now: () => now,
    permissionProvider: async () => permission(),
    credentialsProvider: async () => ({ clientId: 'synthetic-client', activeToken: 'synthetic-token' }),
    fetchImpl: async url => { calls++; return url.endsWith('/auth/authenticateToken') ? response({ access_token: 'synthetic-bearer' }) : response({}); },
  });
  await adapter.authenticate();
  await assert.rejects(adapter.fetcher('https://api.golfintelligence.com/courses/getCourseGroupDetail?PublicId=OTHER', {
    method: 'GET', redirect: 'error', cache: 'no-store', signal: new AbortController().signal,
    headers: { Authorization: 'Bearer synthetic-bearer', Accept: 'application/json' },
  }), /STONY_DETAIL_REQUEST_NOT_ALLOWLISTED/);
  assert.equal(calls, 1, 'only synthetic authentication dispatched');
});

test('does not require an invented per-call provider permission file; provider authentication is authoritative', async () => {
  let credentialReads = 0, calls = 0;
  const adapter = createStonyDetailServerAdapter({
    ownerGrant: ownerGrant(), now: () => now,
    credentialsProvider: async () => { credentialReads++; return { clientId: 'synthetic-client', activeToken: 'synthetic-token' }; },
    fetchImpl: async url => { calls++; return url.endsWith('/auth/authenticateToken')
      ? response({ access_token: 'synthetic-bearer', expires_in: 60 }) : response({}); },
  });
  await adapter.authenticate();
  assert.deepEqual(stonyServerPermissionFailures({developerServerCalls:false}, ownerGrant(), now), []);
  assert.equal(credentialReads, 1);
  assert.equal(calls, 1, 'authentication-only exchange is the provider access check');
});

test('retains the signed one-request and three-credit owner grant boundary', () => {
  const overGrant = ownerGrant(); overGrant.maximumCredits = 4;
  assert.ok(stonyServerPermissionFailures(null, overGrant, now).includes('SIGNED_SINGLE_REQUEST_OWNER_GRANT'));
});

test('authentication redirect or failure stops after one request and is never followed/retried', async () => {
  const calls = [];
  const adapter = createStonyDetailServerAdapter({
    ownerGrant: ownerGrant(), now: () => now,
    permissionProvider: async () => permission(),
    credentialsProvider: async () => ({ clientId: 'synthetic-client', activeToken: 'synthetic-token' }),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(null, { status: 302, headers: { Location: 'https://example.invalid/redirect' } });
    },
  });
  await assert.rejects(adapter.authenticate(), /PROVIDER_AUTH_UNAVAILABLE_NO_RETRY/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.golfintelligence.com/auth/authenticateToken');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.cache, 'no-store');
});

test('request-time permission is required and validated before any provider credential read', async () => {
  let credentialReads = 0, calls = 0;
  const adapter = createStonyDetailServerAdapter({ ownerGrant: ownerGrant(), now: () => now,
    requireRequestTimePermission: true, requestPermissionCA: Buffer.from('not-a-certificate'),
    permissionProvider: async () => ({ algorithm: 'ECDSA-SHA256', payloadBase64: 'e30=', signatureBase64: 'AAAA' }),
    credentialsProvider: async () => { credentialReads++; return { clientId: 'synthetic-client', activeToken: 'synthetic-token' }; },
    fetchImpl: async () => { calls++; return response({ access_token: 'unexpected' }); },
  });
  await assert.rejects(adapter.authenticate(), /REQUEST_TIME_COURSE_PERMISSION_REJECTED/);
  assert.equal(credentialReads, 0);
  assert.equal(calls, 0);
});

test('valid signed request-time permission is checked before provider authentication credentials', async () => {
  const directory=await mkdtemp(join(tmpdir(),'request-time-course-permission-'));
  try {
    const keyPath=join(directory,'permission.key'),certPath=join(directory,'permission.crt');
    execFileSync('openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',keyPath],{stdio:'ignore'});
    execFileSync('openssl',['req','-new','-x509','-key',keyPath,'-out',certPath,'-days','1','-sha256','-subj','/CN=SYNTHETIC-PERMISSION-CA'],{stdio:'ignore'});
    const key=await readFile(keyPath),pinnedCA=new X509Certificate(await readFile(certPath)).raw;
    const payload={schemaVersion:'soulgolf.complete-course-request-permission.v1',environment:'development',publicId:'2XS4FGGP',
      endpoint:'/courses/getCourseGroupDetail',coursePolicySHA256:'a'.repeat(64),requestId:'SYNTHETIC-ONE-SHOT',
      memberScope:'12345678-1234-1234-1234-123456789abc',installationScope:'SYNTHETIC-INSTALL',enrollmentId:'DEV-'+'b'.repeat(64),
      clientCertificateSHA256:'c'.repeat(64),publicKeyX963SHA256:'d'.repeat(64),entitlementRevision:1,providerUpdateRevision:1,
      sourceClass:'STRACKA_INTERNAL',associationSourceSHA256:'e'.repeat(64),nativeIntegrationCommit:'f'.repeat(40),
      ownerApprovalEvidenceRef:'SYNTHETIC-OWNER-APPROVAL',licenseEvidenceRef:'SYNTHETIC-LICENSE',issuedAt:now-1,expiresAt:now+30000,
      maximumRequests:1,maximumCredits:3,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:false};
    const signed=signedMetadata(payload,key);key.fill(0);let credentials=0,calls=0;
    const adapter=createStonyDetailServerAdapter({ownerGrant:ownerGrant(),now:()=>now,requireRequestTimePermission:true,pinnedCA,
      permissionProvider:async()=>signed,requestPermissionCA:pinnedCA,requestPermissionExpected:{publicId:'2XS4FGGP',requestId:'SYNTHETIC-ONE-SHOT',
        coursePolicySHA256:'a'.repeat(64),memberScope:payload.memberScope,installationScope:payload.installationScope,enrollmentId:payload.enrollmentId,
        clientCertificateSHA256:payload.clientCertificateSHA256,publicKeyX963SHA256:payload.publicKeyX963SHA256,
        entitlementRevision:1,providerUpdateRevision:1,maximumCredits:3,maximumRequests:1},
      credentialsProvider:async()=>{credentials++;return{clientId:'synthetic-client',activeToken:'synthetic-token'};},
      fetchImpl:async()=>{calls++;return response({access_token:'synthetic-bearer',expires_in:60});}});
    const result=await adapter.authenticate();assert.equal(result.authenticated,true);assert.equal(credentials,1);assert.equal(calls,1);
    adapter.dispose();
  } finally { await rm(directory,{recursive:true,force:true}); }
});
