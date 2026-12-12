// Default-closed Development-only first-time device enrollment issuer.
// The existing Secure Enclave key remains on-device; this handler accepts only
// its CSR/public-key proof and uses a protected CA signer supplied by runtime.
import { createHash, randomBytes, verify as verifySignature } from 'node:crypto';

export const DEVICE_ENROLLMENT_V3_PATH = '/device/enrollment-v3';
export const DEVICE_ENROLLMENT_V3_SCHEMA = 'soulgolf.device-enrollment-v3.request.v1';
export const DEVICE_ENROLLMENT_V3_CHALLENGE_SCHEMA = 'soulgolf.device-enrollment-v3.challenge.v1';
export const DEVICE_ENROLLMENT_V3_PROOF_SCHEMA = 'soulgolf.device-enrollment-v3.device-proof.v1';
export const DEVICE_ENROLLMENT_V3_RESPONSE_SCHEMA = 'soulgolf.device-enrollment-v3.response.v1';
export const DEVICE_ENROLLMENT_V3_MAX_TTL_MS = 90 * 86400000;
const MAX_CHALLENGE_MS = 60000;
const sha = value => createHash('sha256').update(value).digest('hex');
const exact = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) &&
  JSON.stringify(Object.keys(v).sort()) === JSON.stringify([...keys].sort());
const canonical = v => Buffer.from(JSON.stringify(sortObject(v)), 'utf8');
function sortObject(v) {
  if (Array.isArray(v)) return v.map(sortObject);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map(k => [k, sortObject(v[k])]));
}
const b64 = (value, max) => typeof value === 'string' && value.length <= max &&
  Buffer.from(value, 'base64').toString('base64') === value;
const err = (status, code) => Object.assign(new Error(code), {status});
const CHALLENGE_KEYS = ['schemaVersion','challengeId','nonceBase64','memberScope','installationScope',
  'publicKeyX963SHA256','csrSHA256','entitlementRevision','policyRevision','issuedAt','expiresAt'];
const PROOF_KEYS = ['schemaVersion','canonicalization','purpose','challengeId','challengePayloadSHA256',
  'nonceSHA256','memberScope','installationScope','publicKeyX963SHA256','csrSHA256',
  'entitlementRevision','policyRevision','issuedAt','expiresAt','signatureDerBase64'];

function envelopeShape(e) {
  return exact(e, ['algorithm','payloadBase64','signatureBase64']) && e.algorithm === 'ECDSA-SHA256' &&
    b64(e.payloadBase64, 32768) && b64(e.signatureBase64, 1024);
}
function readSigned(envelope, verifySignedChallenge) {
  if (!envelopeShape(envelope)) throw err(400, 'SIGNED_CHALLENGE_FORMAT_INVALID');
  let value;
  try { value = verifySignedChallenge(envelope); } catch { throw err(403, 'SIGNED_CHALLENGE_SIGNATURE_INVALID'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw err(403, 'SIGNED_CHALLENGE_PAYLOAD_INVALID');
  return { value, payloadBytes: Buffer.from(envelope.payloadBase64, 'base64') };
}

/**
 * `verifyCSR` must verify PKCS#10 self-signature, P-256 curve, public-key
 * equality and CSR SHA. `issueArtifacts` must use only the protected existing
 * Development CA, create clientAuth-only certificate/profile, and preserve the
 * scope/source policy. `artifactRecovery` stores public signed artifacts only
 * in a protected Development store; activation is impossible without it.
 */
export function createDeviceEnrollmentV3({ enabled = false, developmentOnly = false,
  verifyMember, loadEntitlement, store, verifyCSR, signChallenge, verifySignedChallenge, verifyArtifacts,
  issueArtifacts, artifactRecovery, tlsOrigin, tlsLeafSHA256, now = Date.now, random = randomBytes, onStage = async()=>{} } = {}) {
  if (enabled !== true || developmentOnly !== true) return null;
  if (tlsOrigin !== 'https://golf-dev.soulanova.com' || !/^[a-f0-9]{64}$/.test(tlsLeafSHA256 ?? '') ||
      typeof verifyMember !== 'function' || typeof loadEntitlement !== 'function' ||
      typeof verifyCSR !== 'function' || typeof random !== 'function' || typeof signChallenge !== 'function' ||
      typeof verifySignedChallenge !== 'function' || typeof verifyArtifacts !== 'function' || typeof issueArtifacts !== 'function' ||
      store?.developmentOnly !== true || typeof store.loadPolicy !== 'function' ||
      typeof store.loadEnrollment !== 'function' || store.challengeStore?.durable !== true ||
      store.challengeStore?.atomic !== true || typeof store.challengeStore.create !== 'function' ||
      typeof store.challengeStore.consumeAndCreateEnrollment !== 'function' ||
      artifactRecovery?.developmentOnly !== true || artifactRecovery?.durable !== true ||
      typeof artifactRecovery.prepare !== 'function' || typeof artifactRecovery.read !== 'function') {
    throw Error('DEVICE_ENROLLMENT_V3_TRUSTED_DEPENDENCIES_REQUIRED');
  }
  return async function deviceEnrollmentV3({ request, tlsPeer } = {}) {
    const stage=async(outcome,failureCode)=>{try{await onStage({outcome,...(failureCode?{failureCode}:{})});}catch{/* Diagnostics must never alter enrollment decisions. */}};
    const respond = (status, body) => new Response(JSON.stringify(body), { status, headers: {
      'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0',
      'X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'null' } });
    try {
      if (!(request instanceof Request) || request.method !== 'POST' || new URL(request.url).pathname !== DEVICE_ENROLLMENT_V3_PATH ||
          request.headers.has('origin') || request.headers.has('sec-fetch-mode')) throw err(404, 'NOT_FOUND');
      const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]{1,16384})$/)?.[1];
      if (!token) throw err(401, 'AUTHENTICATION_REQUIRED');
      const member = await verifyMember(token);
      if (!member?.id || !Number.isSafeInteger(member.expiresAt) || member.expiresAt <= now()) throw err(401, 'MEMBER_SESSION_INVALID');
      await stage('bearer_authentication_succeeded');
      const text = await request.text();
      if (Buffer.byteLength(text) > 32768) throw err(413, 'REQUEST_TOO_LARGE');
      let body; try { body = JSON.parse(text); } catch { throw err(400, 'REQUEST_JSON_INVALID'); }
      if (!body || typeof body !== 'object' || Array.isArray(body) || body.schemaVersion !== DEVICE_ENROLLMENT_V3_SCHEMA ||
          typeof body.installationScope !== 'string' || !/^[-A-Za-z0-9_]{1,150}$/.test(body.installationScope)) throw err(400, 'REQUEST_INVALID');
      const policy = await store.loadPolicy();
      if (!policy || policy.enabled !== true || policy.maxActiveDevices !== 2 || policy.maxEnrollmentTtlSeconds !== 7776000 ||
          policy.maxCertificateTtlSeconds !== 7776000 || !Number.isSafeInteger(policy.policyRevision) || policy.policyRevision < 1) {
        throw err(423, 'DEVICE_ENROLLMENT_POLICY_DISABLED');
      }
      const entitlement = await loadEntitlement(member.id);
      if (!entitlement || entitlement.memberScope !== member.id || entitlement.active !== true ||
          !Number.isSafeInteger(entitlement.revision) || entitlement.revision < 1 ||
          !Number.isSafeInteger(entitlement.accessUntil) || entitlement.accessUntil <= now()) throw err(403, 'ENTITLEMENT_REQUIRED');

      if (body.action === 'challenge') {
        if (!exact(body, ['schemaVersion','action','installationScope','publicKeyX963Base64','csrDERBase64','csrSHA256','idempotencyKey']) ||
            !b64(body.publicKeyX963Base64, 256) || Buffer.from(body.publicKeyX963Base64,'base64').length !== 65 ||
            Buffer.from(body.publicKeyX963Base64,'base64')[0] !== 4 || !b64(body.csrDERBase64, 24000) ||
            !/^[a-f0-9]{64}$/.test(body.csrSHA256 ?? '') || !/^[A-Za-z0-9_-]{22,120}$/.test(body.idempotencyKey ?? '')) throw err(400, 'REQUEST_INVALID');
        const csr = Buffer.from(body.csrDERBase64,'base64');
        const key = Buffer.from(body.publicKeyX963Base64,'base64');
        if (sha(csr) !== body.csrSHA256) throw err(400,'CSR_DIGEST_INVALID');
        const verifiedCSR = await verifyCSR(csr);
        if (verifiedCSR?.valid !== true || verifiedCSR.csrSHA256 !== body.csrSHA256 ||
            verifiedCSR.publicKeyX963Base64 !== body.publicKeyX963Base64 || verifiedCSR.publicKeyX963SHA256 !== sha(key) ||
            body.installationScope !== `GPS-${verifiedCSR.publicKeyX963SHA256.slice(0,32)}`) throw err(400,'CSR_KEY_BINDING_INVALID');
        const existing = await store.loadEnrollment(member.id, body.installationScope);
        if (existing) throw err(409, 'ENROLLMENT_ALREADY_EXISTS');
        const issuedAt = now(), expiresAt = Math.min(issuedAt + MAX_CHALLENGE_MS, member.expiresAt, entitlement.accessUntil);
        if (expiresAt - issuedAt < 1000) throw err(403,'CHALLENGE_WINDOW_UNAVAILABLE');
        const challengeId = random(24).toString('base64url');
        const nonceBase64 = random(32).toString('base64');
        const payload = { schemaVersion:DEVICE_ENROLLMENT_V3_CHALLENGE_SCHEMA,challengeId,nonceBase64,
          memberScope:member.id,installationScope:body.installationScope,publicKeyX963SHA256:verifiedCSR.publicKeyX963SHA256,
          csrSHA256:body.csrSHA256,entitlementRevision:entitlement.revision,policyRevision:policy.policyRevision,issuedAt,expiresAt };
        const signedChallenge = await signChallenge(Buffer.from(JSON.stringify(payload),'utf8'));
        if (!envelopeShape(signedChallenge)) throw err(503,'CHALLENGE_SIGNING_FAILED');
        const payloadBytes = Buffer.from(signedChallenge.payloadBase64,'base64');
        const verifiedPayload = verifySignedChallenge(signedChallenge);
        if (!payloadBytes.equals(Buffer.from(JSON.stringify(payload),'utf8')) || JSON.stringify(verifiedPayload)!==JSON.stringify(payload)) throw err(503,'CHALLENGE_SIGNER_PAYLOAD_MISMATCH');
        const stored = await store.challengeStore.create({challengeId,nonceSHA256:sha(Buffer.from(nonceBase64,'base64')),
          challengePayloadSHA256:sha(payloadBytes),idempotencyKeySHA256:sha(Buffer.from(body.idempotencyKey)),
          memberScope:member.id,installationScope:body.installationScope,publicKeyX963SHA256:verifiedCSR.publicKeyX963SHA256,
          csrSHA256:body.csrSHA256,entitlementRevision:entitlement.revision,policyRevision:policy.policyRevision,
          issuedAt,expiresAt,signedChallengePayloadBase64:signedChallenge.payloadBase64,
          signedChallengeSignatureBase64:signedChallenge.signatureBase64});
        if (!['created','reused'].includes(stored?.result) || !stored.challenge) throw err(409,'CHALLENGE_CONFLICT');
        const row = stored.challenge;
        const responseEnvelope = {algorithm:'ECDSA-SHA256',payloadBase64:row.signedChallengePayloadBase64,
          signatureBase64:row.signedChallengeSignatureBase64};
        await stage('challenge_issued');
        return respond(200,{schemaVersion:'soulgolf.device-enrollment-v3.challenge-response.v1',signedChallenge:responseEnvelope,
          providerRequests:0,paidRequestsAuthorized:0});
      }

      if (body.action !== 'commit' || !exact(body, ['schemaVersion','action','installationScope','challengeId','signedChallenge','csrDERBase64','deviceProof']) ||
          !/^[A-Za-z0-9_-]{24,120}$/.test(body.challengeId ?? '') || !b64(body.csrDERBase64,24000)) throw err(400,'REQUEST_INVALID');
      if (!exact(body.deviceProof, PROOF_KEYS)) throw err(400,'DEVICE_PROOF_FORMAT_INVALID');
      const proof = body.deviceProof;
      const csr = Buffer.from(body.csrDERBase64,'base64');
      const verifiedCSR = await verifyCSR(csr);
      const {value: challenge, payloadBytes} = readSigned(body.signedChallenge,verifySignedChallenge);
      const challengePayloadSHA256 = sha(payloadBytes), nonceSHA256 = sha(Buffer.from(challenge.nonceBase64 ?? '', 'base64'));
      const proofUnsigned = {...proof}; delete proofUnsigned.signatureDerBase64;
      const proofBytes = canonical(proofUnsigned);
      const signature = b64(proof.signatureDerBase64,1024) ? Buffer.from(proof.signatureDerBase64,'base64') : Buffer.alloc(0);
      if (!exact(challenge,CHALLENGE_KEYS) || challenge.schemaVersion !== DEVICE_ENROLLMENT_V3_CHALLENGE_SCHEMA ||
          challenge.challengeId !== body.challengeId || challenge.memberScope !== member.id ||
          challenge.installationScope !== body.installationScope || challenge.csrSHA256 !== verifiedCSR?.csrSHA256 ||
          challenge.publicKeyX963SHA256 !== verifiedCSR?.publicKeyX963SHA256 || challenge.entitlementRevision !== entitlement.revision ||
          challenge.policyRevision !== policy.policyRevision || !Number.isSafeInteger(challenge.issuedAt) ||
          !Number.isSafeInteger(challenge.expiresAt) || challenge.expiresAt - challenge.issuedAt > MAX_CHALLENGE_MS ||
          now() < challenge.issuedAt || !verifiedCSR?.valid ||
          sha(csr) !== challenge.csrSHA256 || proof.schemaVersion !== DEVICE_ENROLLMENT_V3_PROOF_SCHEMA ||
          proof.canonicalization !== 'sorted-keys-utf8-v1' || proof.purpose !== 'soulgolf.device-enrollment-v3' ||
          proof.challengeId !== challenge.challengeId || proof.challengePayloadSHA256 !== challengePayloadSHA256 ||
          proof.nonceSHA256 !== nonceSHA256 || proof.memberScope !== member.id || proof.installationScope !== body.installationScope ||
          proof.publicKeyX963SHA256 !== challenge.publicKeyX963SHA256 || proof.csrSHA256 !== challenge.csrSHA256 ||
          proof.entitlementRevision !== entitlement.revision || proof.policyRevision !== policy.policyRevision ||
          proof.issuedAt !== challenge.issuedAt || proof.expiresAt !== challenge.expiresAt || !signature.length ||
          !verifySignature('sha256',proofBytes,verifiedCSR.publicKey,signature)) throw err(403,'DEVICE_PROOF_INVALID');

      await stage('proof_verification_succeeded');

      const proofSHA256 = sha(canonical(proof));
      const prior = await artifactRecovery.read({challengeId:challenge.challengeId,deviceProofSHA256:proofSHA256});
      const expiredChallenge = now() >= challenge.expiresAt;
      if (expiredChallenge && !prior?.artifacts) throw err(403,'CHALLENGE_EXPIRED');
      let artifacts = prior?.artifacts;
      if (!artifacts) artifacts = await issueArtifacts({memberScope:member.id,installationScope:body.installationScope,
        publicKeyX963SHA256:challenge.publicKeyX963SHA256,publicKeyX963Base64:verifiedCSR.publicKeyX963Base64,
        csrDER:csr,csrSHA256:challenge.csrSHA256,policy,entitlement,now:now()});
      validateArtifacts(artifacts,challenge,tlsLeafSHA256,now());
      if (await verifyArtifacts(artifacts,{challenge,tlsLeafSHA256,policy,entitlement,now:now()}) !== true) throw err(503,'ENROLLMENT_ARTIFACTS_SIGNATURE_INVALID');
      if (await artifactRecovery.prepare({challengeId:challenge.challengeId,deviceProofSHA256:proofSHA256,artifacts}) !== true) throw err(503,'ENROLLMENT_ARTIFACT_ESCROW_FAILED');
      const result = await store.challengeStore.consumeAndCreateEnrollment({challengeId:challenge.challengeId,
        nonceSHA256,challengePayloadSHA256,deviceProofSHA256:proofSHA256,memberScope:member.id,
        installationScope:body.installationScope,publicKeyX963Base64:verifiedCSR.publicKeyX963Base64,
        publicKeyX963SHA256:challenge.publicKeyX963SHA256,csrSHA256:challenge.csrSHA256,
        entitlementRevision:entitlement.revision,policyRevision:policy.policyRevision,enrollmentId:artifacts.enrollmentId,
        clientCertificateSHA256:artifacts.clientCertificateSHA256,enrollmentExpiresAt:artifacts.enrollmentExpiresAt,
        certificateExpiresAt:artifacts.certificateExpiresAt,profileSHA256:artifacts.profileSHA256,
        profileOrigin:tlsOrigin,profileServerCertificateSHA256:tlsLeafSHA256,
        profileTlsTrust:'system-pki-hostname-validated+signed-leaf-sha256'});
      if (expiredChallenge && result !== 'committed') throw err(403,'CHALLENGE_EXPIRED');
      if (!['enrolled','committed'].includes(result)) throw err(result === 'replay' ? 409 : 403, `ENROLLMENT_${String(result ?? 'INVALID').toUpperCase()}`);
      // A procedure's success token is not sufficient evidence for returning
      // the signed profile to the device. Confirm the exact member/device
      // record and issued artifact bindings through the authenticated store
      // read path before emitting success telemetry or HTTP 200.
      const persisted=await store.loadEnrollment(member.id,body.installationScope);
      if(persisted?.state!=='active'||persisted.memberScope!==member.id||persisted.installationScope!==body.installationScope||
        persisted.publicKeyX963SHA256!==challenge.publicKeyX963SHA256||persisted.clientCertificateSHA256!==artifacts.clientCertificateSHA256||
        persisted.enrollmentId!==artifacts.enrollmentId||persisted.profileRevision!==1||persisted.profileSHA256!==artifacts.profileSHA256||
        persisted.profileOrigin!==tlsOrigin||persisted.profileServerCertificateSHA256!==tlsLeafSHA256||
        persisted.profileTlsTrust!=='system-pki-hostname-validated+signed-leaf-sha256'||
        persisted.enrollmentExpiresAt!==artifacts.enrollmentExpiresAt||persisted.certificateExpiresAt!==artifacts.certificateExpiresAt){
        throw err(503,'ENROLLMENT_DURABLE_READBACK_FAILED');
      }
      await stage('certificate_issuance_succeeded');
      return respond(200,{schemaVersion:DEVICE_ENROLLMENT_V3_RESPONSE_SCHEMA,...artifacts,
        providerRequests:0,paidRequestsAuthorized:0});
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 503;
      const allowed = new Set(['NOT_FOUND','AUTHENTICATION_REQUIRED','MEMBER_SESSION_INVALID','REQUEST_TOO_LARGE','REQUEST_JSON_INVALID',
        'REQUEST_INVALID','CSR_DIGEST_INVALID','CSR_KEY_BINDING_INVALID','ENROLLMENT_ALREADY_EXISTS','CHALLENGE_WINDOW_UNAVAILABLE',
        'CHALLENGE_SIGNING_FAILED','CHALLENGE_SIGNER_PAYLOAD_MISMATCH','CHALLENGE_CONFLICT','DEVICE_PROOF_FORMAT_INVALID',
        'DEVICE_PROOF_INVALID','DEVICE_ENROLLMENT_POLICY_DISABLED','ENTITLEMENT_REQUIRED','ENROLLMENT_REPLAY','ENROLLMENT_STALE',
        'ENROLLMENT_EXPIRED','ENROLLMENT_CHALLENGE_MISMATCH','ENROLLMENT_POLICY_UNCONFIGURED','ENROLLMENT_ENTITLEMENT_STALE',
        'ENROLLMENT_EXPIRY_INVALID','ENROLLMENT_DEVICE_LIMIT','ENROLLMENT_CONFLICT','ENROLLMENT_INVALID',
        'ENROLLMENT_ARTIFACTS_INVALID','ENROLLMENT_PROFILE_HASH_INVALID','ENROLLMENT_ARTIFACTS_SIGNATURE_INVALID','ENROLLMENT_ARTIFACT_ESCROW_FAILED',
        'ENROLLMENT_ARTIFACT_ISSUANCE_FAILED','DEVICE_ENROLLMENT_CERTIFICATE_WINDOW_UNAVAILABLE','DEVICE_ENROLLMENT_CSR_CONVERSION_FAILED',
        'DEVICE_ENROLLMENT_CA_SIGNING_FAILED','DEVICE_ENROLLMENT_ISSUED_CERTIFICATE_INVALID','DEVICE_ENROLLMENT_CLIENT_CERTIFICATE_INVALID',
        'DEVICE_ENROLLMENT_CLIENT_AUTH_USAGE_INVALID','CHALLENGE_EXPIRED','SIGNED_CHALLENGE_FORMAT_INVALID',
        'SIGNED_CHALLENGE_SIGNATURE_INVALID','SIGNED_CHALLENGE_PAYLOAD_INVALID',
        'DEVICE_ENROLLMENT_AUTHORITY_UNAVAILABLE','DEVICE_ENROLLMENT_AUTHORITY_RESPONSE_INVALID',
        'DEVICE_ENROLLMENT_STORE_UNAVAILABLE','DEVICE_ENROLLMENT_STORE_RESPONSE_INVALID','DEVICE_ENROLLMENT_STORE_CONFLICT',
        'ENROLLMENT_DURABLE_READBACK_FAILED']);
      const code = allowed.has(error?.message) ? error.message : 'DEVICE_ENROLLMENT_UNAVAILABLE';
      if(status===401)await stage('authentication_failed',code);
      else if(/PROOF/.test(code)||code==='SIGNED_CHALLENGE_SIGNATURE_INVALID')await stage('proof_verification_failed',code);
      else if(/CHALLENGE/.test(code))await stage('challenge_issuance_failed',code);
      else if(code==='ENROLLMENT_DURABLE_READBACK_FAILED')await stage('enrollment_store_readback_failed',code);
      else if(/STORE/.test(code))await stage('enrollment_store_failed',code);
      else if(/CERTIFICATE|ARTIFACT|CA_SIGNING|CSR_CONVERSION/.test(code))await stage('certificate_issuance_failed',code);
      return respond(status >= 400 && status < 600 ? status : 503,{schemaVersion:DEVICE_ENROLLMENT_V3_RESPONSE_SCHEMA+'.error.v1',available:false,code,providerRequests:0,paidRequestsAuthorized:0});
    }
  };
}

function validateArtifacts(a,challenge,tlsLeafSHA256,now=Date.now()) {
  if (!a || a.schemaVersion !== DEVICE_ENROLLMENT_V3_RESPONSE_SCHEMA ||
      !exact(a,['schemaVersion','signedProfile','clientCertificateDERBase64','caCertificateDERBase64','enrollmentId',
        'installationScope','publicKeyX963SHA256','clientCertificateSHA256','profileSHA256','enrollmentExpiresAt','certificateExpiresAt']) ||
      !/^[A-Za-z0-9_:.\-]{1,150}$/.test(a.enrollmentId ?? '') || a.installationScope !== challenge.installationScope ||
      a.publicKeyX963SHA256 !== challenge.publicKeyX963SHA256 || !/^[a-f0-9]{64}$/.test(a.clientCertificateSHA256 ?? '') ||
      !/^[a-f0-9]{64}$/.test(a.profileSHA256 ?? '') || !b64(a.clientCertificateDERBase64,16384) ||
      !b64(a.caCertificateDERBase64,16384) || !exact(a.signedProfile,['algorithm','payloadBase64','signatureBase64']) || a.signedProfile.algorithm !== 'ECDSA-SHA256' ||
      !b64(a.signedProfile.payloadBase64,32768) || !b64(a.signedProfile.signatureBase64,1024) ||
      !Number.isSafeInteger(a.enrollmentExpiresAt) || !Number.isSafeInteger(a.certificateExpiresAt) ||
      a.enrollmentExpiresAt <= now || a.certificateExpiresAt > a.enrollmentExpiresAt) {
    throw err(503,'ENROLLMENT_ARTIFACTS_INVALID');
  }
  const profileBytes = Buffer.from(a.signedProfile.payloadBase64,'base64');
  if (sha(profileBytes) !== a.profileSHA256) throw err(503,'ENROLLMENT_PROFILE_HASH_INVALID');
}


/** Node HTTPS bridge for the default-closed enrollment handler. */
export function createDeviceEnrollmentV3NodeRoute(handler,{maxBytes=32768}={}) {
  if(typeof handler!=='function'||!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>65536)
    throw Error('DEVICE_ENROLLMENT_V3_ADAPTER_CONFIG_INVALID');
  return async(req,res)=>{
    const send=(status,code)=>{if(!res.headersSent){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({available:false,code,providerRequests:0,paidRequestsAuthorized:0}));}};
    try{
      if(req.method!=='POST'||req.url!==DEVICE_ENROLLMENT_V3_PATH)return send(404,'NOT_FOUND');
      if(req.socket?.encrypted!==true)return send(403,'HTTPS_REQUIRED');
      const chunks=[];let size=0;for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>maxBytes)return send(413,'REQUEST_TOO_LARGE');chunks.push(bytes);}
      const headers=new Headers();for(const key of ['authorization','content-type','content-length','origin','sec-fetch-mode']){const v=req.headers[key];if(typeof v==='string')headers.set(key,v);}
      const request=new Request('https://golf-dev.soulanova.com'+DEVICE_ENROLLMENT_V3_PATH,{method:'POST',headers,body:Buffer.concat(chunks),duplex:'half'});
      const response=await handler({request});const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>65536)return send(502,'RESPONSE_TOO_LARGE');
      res.writeHead(response.status,Object.fromEntries(response.headers.entries()));res.end(bytes);
    }catch{send(500,'DEVICE_ENROLLMENT_ADAPTER_FAILURE');}
  };
}
