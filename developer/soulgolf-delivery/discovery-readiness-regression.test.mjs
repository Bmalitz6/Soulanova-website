import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { prepareDevelopmentFairwayMapperGeometry, prepareDevelopmentMemberGolfStartup } from './development-gateway.mjs';

const service = { schemaVersion: 'soulgolf.development-member-golf-service.v3', environment: 'development', serviceAvailable: true };
const credentialsDescriptor = { credentialsFile: '/synthetic/credentials.json' };
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const serviceRoleJWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', ref: 'rhkaerduobytsmezllpe', role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600 })}.synthetic_signature`;
const credentials = { supabaseUrl: 'https://rhkaerduobytsmezllpe.supabase.co', secretKey: 'sb_secret_SYNTHETIC_ONLY', serviceRoleJWT };

async function tlsFixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'soulgolf-discovery-readiness-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const keyPath = join(directory, 'leaf.key');
  const certPath = join(directory, 'leaf.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes',
    '-keyout', keyPath, '-out', certPath, '-days', '2', '-subj', '/CN=golf-dev.soulanova.com',
    '-addext', 'subjectAltName=DNS:golf-dev.soulanova.com', '-addext', 'keyUsage=digitalSignature'], { stdio: 'ignore' });
  return { certificate: new X509Certificate(await readFile(certPath)).raw, privateKey: await readFile(keyPath), directory };
}

test('V2 discovery readiness uses verified stable TLS signer without optional device-enrollment runtime', async t => {
  const tls = await tlsFixture(t);
  const config = {
    developmentProjectRef: 'rhkaerduobytsmezllpe', directory: tls.directory,
    // providerDirectory is optional in the trusted runtime adapter; it
    // defaults to <directory>/provider and must not gate route readiness.
    developmentMemberGolfRuntimeConfigFile: '/synthetic/member-runtime.json',
    deviceEnrollmentV3RuntimeConfigFile: '/synthetic/enrollment-runtime.json',
  };
  const readConfig = async path => {
    if (path === config.developmentMemberGolfRuntimeConfigFile) return JSON.stringify(service);
    if (path === config.deviceEnrollmentV3RuntimeConfigFile) return JSON.stringify(credentialsDescriptor);
    if (path === credentialsDescriptor.credentialsFile) return JSON.stringify(credentials);
    throw Error('SYNTHETIC_UNEXPECTED_CONFIG_PATH');
  };
  const result = await prepareDevelopmentMemberGolfStartup(config, {
    readConfig, verifyMember: async () => ({ id: '11111111-1111-4111-8111-111111111111' }),
    tlsLeafCertificateDER: tls.certificate, tlsLeafPrivateKey: tls.privateKey,
    prepareDeviceEnrollmentV3: null, prepareMemberCourseAcquisitionV2: null,
  });

  assert.equal(result.handlerReadiness.memberCourseDiscoveryV2, true);
  assert.equal(typeof result.handlers.memberCourseDiscoveryV2Handler, 'function');
  assert.equal(result.handlerReadiness.memberCourseAcquisitionV2, false);
  assert.equal(result.handlerReadiness.directWatchV3, false);
  assert.deepEqual(result.discoveryTrust?.certificateDER, tls.certificate);
  const geometryHandler = () => {};
  const geometry = await prepareDevelopmentFairwayMapperGeometry({ fairwayMapperApiKeyFile: '/synthetic/fairwaymapper.key' }, {
    discoveryTrust: result.discoveryTrust,
    verifyMember: async () => null,
    prepare: async config => {
      assert.deepEqual(config.pinnedCA, tls.certificate);
      return { handler: geometryHandler };
    },
  });
  assert.equal(geometry.handler, geometryHandler);
});

test('discovery readiness stays closed when the stable TLS signer does not match its key', async t => {
  const tls = await tlsFixture(t);
  const other = await tlsFixture(t);
  const config = {
    developmentProjectRef: 'rhkaerduobytsmezllpe', directory: tls.directory,
    providerDirectory: join(tls.directory, 'provider'), developmentMemberGolfRuntimeConfigFile: '/synthetic/member-runtime.json',
    deviceEnrollmentV3RuntimeConfigFile: '/synthetic/enrollment-runtime.json',
  };
  const readConfig = async path => path === config.developmentMemberGolfRuntimeConfigFile ? JSON.stringify(service) :
    path === config.deviceEnrollmentV3RuntimeConfigFile ? JSON.stringify(credentialsDescriptor) :
    path === credentialsDescriptor.credentialsFile ? JSON.stringify(credentials) : (() => { throw Error('SYNTHETIC_UNEXPECTED_CONFIG_PATH'); })();
  const result = await prepareDevelopmentMemberGolfStartup(config, {
    readConfig, verifyMember: async () => ({ id: '11111111-1111-4111-8111-111111111111' }),
    tlsLeafCertificateDER: tls.certificate, tlsLeafPrivateKey: other.privateKey,
    prepareDeviceEnrollmentV3: null, prepareMemberCourseAcquisitionV2: null,
  });
  assert.equal(result.handlerReadiness.memberCourseDiscoveryV2, false);
  assert.equal(result.discoveryTrust, null);
  assert.equal(result.handlers.memberCourseDiscoveryV2Handler instanceof Function, true);
  const response = result.handlers.memberCourseDiscoveryV2Handler;
  let statusCode;
  await response({}, { headersSent: false, writableEnded: false, writeHead(status) { statusCode = status; this.headersSent = true; }, end() { this.writableEnded = true; } });
  assert.equal(statusCode, 503);
});
