// Metadata-only V2 endpoint-profile migration. It preserves the enrolled phone
// identity and expiry; it cannot authorize course data or create provider calls.
import {createHash, randomBytes, X509Certificate, verify as verifySignature} from 'node:crypto';

export const ENDPOINT_PROFILE_MIGRATION_PATH = '/device/profile-endpoint-renewal-v1';
export const ENDPOINT_PROFILE_MIGRATION_SCHEMA = 'soulgolf.gps.endpoint-profile-renewal.v1';
export const STABLE_DEVELOPMENT_ORIGIN = 'https://golf-dev.soulanova.com';
export const STABLE_TLS_MODE = 'system-pki-hostname-validated+signed-leaf-sha256';
const sha = value => createHash('sha256').update(value).digest('hex');
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
const base64 = value => typeof value === 'string' && value.length <= 65536 &&
  Buffer.from(value, 'base64').toString('base64') === value;
const routeError = (status, code) => Object.assign(Error(code), {status});
const VALIDATION_CODES = new Set([
  'NOT_FOUND','REQUEST_TOO_LARGE','REQUEST_JSON_INVALID','REQUEST_INVALID',
  'AUTHENTICATION_REQUIRED','MEMBER_SESSION_INVALID','DEVICE_MTLS_REQUIRED',
  'PROFILE_IDENTITY_INVALID','PROFILE_MEMBER_OR_EXPIRY_INVALID','ENROLLMENT_BINDING_INVALID','DEVICE_ENROLLMENT_REVOKED',
  'DEVICE_CERTIFICATE_BINDING_INVALID','DEVICE_KEY_BINDING_INVALID','DEVICE_KEY_TYPE_INVALID',
  'STALE_PROFILE_REVISION','MIGRATION_WINDOW_EXCEEDS_ENROLLMENT','CHALLENGE_ID_CONFLICT',
  'SIGNED_CHALLENGE_BINDING_INVALID','DEVICE_PROOF_BINDING_INVALID','DEVICE_PROOF_SIGNATURE_INVALID',
  'IMMUTABLE_IDENTITY_CHANGED','CHALLENGE_REPLAY_OR_PROFILE_REVISION_CONFLICT',
  'PROFILE_MIGRATION_STORE_UNAVAILABLE','PROFILE_MIGRATION_STORE_RESPONSE_INVALID',
  'PROFILE_MIGRATION_STORE_CONFLICT',
  'PROFILE_ENVELOPE_FORMAT_INVALID','PROFILE_ENVELOPE_SIGNATURE_INVALID',
  'PROFILE_ENVELOPE_VERIFIER_FAILURE','PROFILE_EMBEDDED_CA_MALFORMED',
  'PROFILE_EMBEDDED_CA_MISMATCH',
]);

const CHALLENGE_KEYS = ['schemaVersion','challengeId','nonceBase64','memberScope','installationScope',
  'enrollmentId','clientCertificateSHA256','publicKeyX963SHA256','priorProfileSHA256',
  'priorProfileRevision','targetOrigin','targetServerCertificateSHA256','tlsTrust',
  'issuedAt','expiresAt'];
const PROOF_KEYS = ['schemaVersion','canonicalization','purpose','challengeId','challengePayloadSHA256',
  'nonceSHA256','memberScope','installationScope','enrollmentId','clientCertificateSHA256',
  'publicKeyX963SHA256','priorProfileSHA256','targetOrigin','targetServerCertificateSHA256',
  'tlsTrust','issuedAt','expiresAt','signatureDerBase64'];

function profileIdentity(profile) {
  if (profile?.schemaVersion !== 'soulgolf.gps.enrollment.v2' ||
      profile.developmentProjectRef !== 'rhkaerduobytsmezllpe' ||
      typeof profile.memberScope !== 'string' || typeof profile.installationScope !== 'string' ||
      typeof profile.enrollmentId !== 'string' || !Number.isSafeInteger(profile.enrollmentExpiresAt) ||
      !/^[a-f0-9]{64}$/.test(profile.clientCertificateSHA256 ?? '') ||
      !/^[a-f0-9]{64}$/.test(profile.publicKeyX963SHA256 ?? '')) throw routeError(403, 'PROFILE_IDENTITY_INVALID');
}

function stableOriginAndLeaf(origin, leaf) {
  if (origin !== STABLE_DEVELOPMENT_ORIGIN || !/^[a-f0-9]{64}$/.test(leaf ?? '')) {
    throw routeError(500, 'STABLE_TLS_BINDING_UNAVAILABLE');
  }
}

function canonicalProof(proof) {
  return Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(proof).sort().map(k => [k, proof[k]]))), 'utf8');
}

function clientPublicKey(peerCertificate, expectedSHA256) {
  if (!Buffer.isBuffer(peerCertificate) || !peerCertificate.length) throw routeError(403, 'DEVICE_CERTIFICATE_REQUIRED');
  const cert = new X509Certificate(peerCertificate);
  const spki = cert.publicKey.export({type: 'spki', format: 'der'});
  // P-256 SubjectPublicKeyInfo is the fixed 26-byte DER prefix followed by the
  // 65-byte uncompressed X9.63 point. Reject all other certificate key types.
  const prefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  if (cert.publicKey.asymmetricKeyType !== 'ec' || cert.publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
      spki.length !== prefix.length + 65 || !spki.subarray(0, prefix.length).equals(prefix)) {
    throw routeError(403, 'DEVICE_KEY_TYPE_INVALID');
  }
  const x963 = spki.subarray(prefix.length);
  if (sha(x963) !== expectedSHA256) throw routeError(403, 'DEVICE_KEY_BINDING_INVALID');
  return cert.publicKey;
}

function peerMatchesEnrollment(peerCertificate, enrollment) {
  try {
    if (!enrollment || !Buffer.isBuffer(peerCertificate) || !peerCertificate.length ||
        sha(peerCertificate) !== enrollment.clientCertificateSHA256) return false;
    clientPublicKey(peerCertificate, enrollment.publicKeyX963SHA256);
    return true;
  } catch { return false; }
}

/**
 * @param {object} deps
 * @param {(token:string)=>Promise<{id:string,expiresAt:number}|null>} deps.verifyMember
 * @param {(envelope:object)=>Promise<object>} deps.verifyExistingProfile
 * @param {(member:string,installation:string)=>Promise<object>} deps.loadEnrollment
 * @param {(bytes:Buffer)=>object} deps.signWithExistingEnrollmentCA
 * @param {(envelope:object)=>object} deps.verifyWithExistingEnrollmentCA
 * @param {{durable:true,atomic:true,create:Function,consumeAndCommitProfile:Function}} deps.challengeStore
 */
export function createEndpointProfileMigrationV1({verifyMember, verifyExistingProfile, loadEnrollment,
  signWithExistingEnrollmentCA, verifyWithExistingEnrollmentCA, challengeStore, stableServerLeafSHA256,
  now = Date.now, random = randomBytes} = {}) {
  if (![verifyMember, verifyExistingProfile, loadEnrollment, signWithExistingEnrollmentCA,
    verifyWithExistingEnrollmentCA].every(fn => typeof fn === 'function') ||
      challengeStore?.durable !== true || challengeStore?.atomic !== true ||
      typeof challengeStore.create !== 'function' || typeof challengeStore.consumeAndCommitProfile !== 'function') {
    throw Error('ENDPOINT_PROFILE_MIGRATION_TRUSTED_DEPENDENCIES_REQUIRED');
  }
  stableOriginAndLeaf(STABLE_DEVELOPMENT_ORIGIN, stableServerLeafSHA256);

  return async function endpointProfileMigration({request, tlsPeer} = {}) {
    let stage='request_validation';
    const respond = (status, body) => new Response(JSON.stringify(body), {status, headers:{
      'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0',
      'X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'null'}});
    try {
      if (!(request instanceof Request) || request.method !== 'POST' || new URL(request.url).pathname !== ENDPOINT_PROFILE_MIGRATION_PATH ||
          request.headers.has('origin') || request.headers.has('sec-fetch-mode')) throw routeError(404, 'NOT_FOUND');
      if (request.body && Number(request.headers.get('content-length') ?? 0) > 32768) throw routeError(413, 'REQUEST_TOO_LARGE');
      const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]{1,16384})$/)?.[1];
      if (!token) throw routeError(401, 'AUTHENTICATION_REQUIRED');
      stage='member_authentication';
      const member = await verifyMember(token);
      if (!member?.id || !Number.isSafeInteger(member.expiresAt) || member.expiresAt <= now()) throw routeError(401, 'MEMBER_SESSION_INVALID');
      if (tlsPeer?.encrypted !== true || tlsPeer.authorized !== true) throw routeError(403, 'DEVICE_MTLS_REQUIRED');

      const text = await request.text();
      if (Buffer.byteLength(text) > 32768) throw routeError(413, 'REQUEST_TOO_LARGE');
      let body;
      try { body=JSON.parse(text); } catch { throw routeError(400,'REQUEST_JSON_INVALID'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw routeError(400, 'REQUEST_INVALID');
      const mode = body.action;
      const expected = mode === 'challenge'
        ? ['schemaVersion','action','installationScope','signedProfile']
        : ['schemaVersion','action','installationScope','signedProfile','signedChallenge','deviceProof'];
      if (!exact(body, expected) || body.schemaVersion !== ENDPOINT_PROFILE_MIGRATION_SCHEMA ||
          !['challenge','renew'].includes(mode) || typeof body.installationScope !== 'string') throw routeError(400, 'REQUEST_INVALID');

      stage='enrollment_lookup';
      if (typeof body.installationScope !== 'string' || body.installationScope.length < 1 || body.installationScope.length > 150) {
        throw routeError(400, 'REQUEST_INVALID');
      }
      const enrollment = await loadEnrollment(member.id, body.installationScope);
      // Recovery must remain possible if a revoked installation's local
      // signed profile is damaged. Disclose revocation only after the JWT
      // member + requested installation select a unique server row and the
      // actual TLS peer certificate and P-256 key exactly match that row.
      if (enrollment?.revokedAt != null && enrollment.memberScope === member.id &&
          enrollment.installationScope === body.installationScope &&
          peerMatchesEnrollment(tlsPeer.peerCertificate, enrollment)) {
        throw routeError(410, 'DEVICE_ENROLLMENT_REVOKED');
      }

      stage='profile_signature_verification';
      const profile = await verifyExistingProfile(body.signedProfile);
      profileIdentity(profile);
      if (profile.memberScope !== member.id || profile.installationScope !== body.installationScope ||
          profile.enrollmentExpiresAt <= now() || !base64(profile.caDERBase64)) throw routeError(403, 'PROFILE_MEMBER_OR_EXPIRY_INVALID');
      const legacyEnrollment = enrollment?.enrollmentId == null && enrollment?.profileRevision === 1 &&
        enrollment?.profileSHA256 == null;
      if (!enrollment || enrollment.memberScope !== member.id || enrollment.installationScope !== body.installationScope ||
          (legacyEnrollment ? profile.profileRevision != null && profile.profileRevision !== 1 : enrollment.enrollmentId !== profile.enrollmentId) ||
          enrollment.clientCertificateSHA256 !== profile.clientCertificateSHA256 ||
          enrollment.publicKeyX963SHA256 !== profile.publicKeyX963SHA256 ||
          enrollment.enrollmentExpiresAt !== profile.enrollmentExpiresAt ||
          !Number.isSafeInteger(enrollment.profileRevision) || enrollment.profileRevision < 1 ||
          (enrollment.profileSHA256 != null && !/^[a-f0-9]{64}$/.test(enrollment.profileSHA256))) {
        throw routeError(403, 'ENROLLMENT_BINDING_INVALID');
      }
      stage='peer_certificate_verification';
      const peer = tlsPeer.peerCertificate;
      if (!Buffer.isBuffer(peer) || sha(peer) !== profile.clientCertificateSHA256) throw routeError(403, 'DEVICE_CERTIFICATE_BINDING_INVALID');
      const publicKey = clientPublicKey(peer, profile.publicKeyX963SHA256);
      if (enrollment.state !== 'active') throw routeError(403, 'ENROLLMENT_BINDING_INVALID');
      const oldProfileBytes = Buffer.from(body.signedProfile.payloadBase64, 'base64');
      const oldProfileSHA256 = sha(oldProfileBytes);
      // Existing enrollments predate server profile-revision tracking. Permit
      // exactly the initial v1->v2 endpoint migration only when the database
      // revision is 1 and has no pinned profile hash. The atomic commit pins
      // this exact signed profile hash and increments the revision; later
      // migrations must match both values, preventing rollback/replay.
      const profileRevision = profile.profileRevision ?? 1;
      if ((enrollment.profileSHA256 != null && enrollment.profileSHA256 !== oldProfileSHA256) ||
          profileRevision !== enrollment.profileRevision ||
          (enrollment.profileSHA256 == null && enrollment.profileRevision !== 1)) {
        throw routeError(409, 'STALE_PROFILE_REVISION');
      }
      const issuedAt = now(), expiresAt = issuedAt + 60_000;
      if (expiresAt > Math.min(member.expiresAt, profile.enrollmentExpiresAt, enrollment.enrollmentExpiresAt)) throw routeError(403, 'MIGRATION_WINDOW_EXCEEDS_ENROLLMENT');

      if (mode === 'challenge') {
        stage='challenge_signing';
        const challenge = {schemaVersion: ENDPOINT_PROFILE_MIGRATION_SCHEMA + '.challenge.v1',
          challengeId: random(24).toString('hex'), nonceBase64: random(32).toString('base64'),
          memberScope: member.id, installationScope: body.installationScope, enrollmentId: profile.enrollmentId,
          clientCertificateSHA256: profile.clientCertificateSHA256, publicKeyX963SHA256: profile.publicKeyX963SHA256,
          priorProfileSHA256: oldProfileSHA256, priorProfileRevision: enrollment.profileRevision,
          targetOrigin: STABLE_DEVELOPMENT_ORIGIN, targetServerCertificateSHA256: stableServerLeafSHA256,
          tlsTrust: STABLE_TLS_MODE, issuedAt, expiresAt};
        const signedChallenge = await signWithExistingEnrollmentCA(Buffer.from(JSON.stringify(challenge)));
        stage='challenge_store_insert';
        const created=await challengeStore.create({challengeId:challenge.challengeId,nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),
          challengePayloadSHA256:sha(Buffer.from(signedChallenge.payloadBase64,'base64')),memberScope:member.id,
          installationScope:body.installationScope,clientCertificateSHA256:profile.clientCertificateSHA256,
          enrollmentId:profile.enrollmentId,publicKeyX963SHA256:profile.publicKeyX963SHA256,
          priorProfileSHA256:oldProfileSHA256,priorProfileRevision:enrollment.profileRevision,
          targetOrigin:challenge.targetOrigin,targetServerCertificateSHA256:challenge.targetServerCertificateSHA256,
          tlsTrust:challenge.tlsTrust,issuedAt,expiresAt});
        if(created!==true)throw routeError(409,'CHALLENGE_ID_CONFLICT');
        return respond(200,{schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA + '.challenge-response.v1',signedChallenge,
          providerRequests:0,paidRequestsAuthorized:0});
      }

      stage='phone_proof_validation';
      const signedChallenge = body.signedChallenge;
      const challenge = verifyWithExistingEnrollmentCA(signedChallenge);
      if (!exact(challenge, CHALLENGE_KEYS) || challenge.schemaVersion !== ENDPOINT_PROFILE_MIGRATION_SCHEMA + '.challenge.v1' ||
          challenge.targetOrigin !== STABLE_DEVELOPMENT_ORIGIN || challenge.targetServerCertificateSHA256 !== stableServerLeafSHA256 ||
          challenge.tlsTrust !== STABLE_TLS_MODE || challenge.memberScope !== member.id ||
          challenge.installationScope !== body.installationScope || challenge.enrollmentId !== profile.enrollmentId ||
          challenge.clientCertificateSHA256 !== profile.clientCertificateSHA256 ||
          challenge.publicKeyX963SHA256 !== profile.publicKeyX963SHA256 || challenge.priorProfileSHA256 !== oldProfileSHA256 ||
          challenge.priorProfileRevision !== enrollment.profileRevision || !base64(challenge.nonceBase64) ||
          !Number.isSafeInteger(challenge.issuedAt) || !Number.isSafeInteger(challenge.expiresAt) ||
          challenge.expiresAt - challenge.issuedAt !== 60_000 || now() < challenge.issuedAt || now() >= challenge.expiresAt) {
        throw routeError(403, 'SIGNED_CHALLENGE_BINDING_INVALID');
      }
      const proof = body.deviceProof;
      if (!exact(proof, PROOF_KEYS) || proof.schemaVersion !== ENDPOINT_PROFILE_MIGRATION_SCHEMA + '.proof.v1' ||
          proof.canonicalization !== 'sorted-keys-utf8-v1' || proof.purpose !== ENDPOINT_PROFILE_MIGRATION_SCHEMA ||
          proof.challengeId !== challenge.challengeId || proof.challengePayloadSHA256 !== sha(Buffer.from(signedChallenge.payloadBase64,'base64')) ||
          proof.nonceSHA256 !== sha(Buffer.from(challenge.nonceBase64,'base64')) || proof.memberScope !== member.id ||
          proof.installationScope !== body.installationScope || proof.enrollmentId !== profile.enrollmentId ||
          proof.clientCertificateSHA256 !== profile.clientCertificateSHA256 || proof.publicKeyX963SHA256 !== profile.publicKeyX963SHA256 ||
          proof.priorProfileSHA256 !== oldProfileSHA256 || proof.targetOrigin !== STABLE_DEVELOPMENT_ORIGIN ||
          proof.targetServerCertificateSHA256 !== stableServerLeafSHA256 || proof.tlsTrust !== STABLE_TLS_MODE ||
          proof.issuedAt !== challenge.issuedAt || proof.expiresAt !== challenge.expiresAt ||
          !base64(proof.signatureDerBase64)) throw routeError(403, 'DEVICE_PROOF_BINDING_INVALID');
      stage='phone_proof_signature_verification';
      const signature = Buffer.from(proof.signatureDerBase64, 'base64');
      const {signatureDerBase64, ...signedProof} = proof;
      if (!verifySignature('sha256', canonicalProof(signedProof), publicKey, signature)) throw routeError(403, 'DEVICE_PROOF_SIGNATURE_INVALID');
      const deviceProofSHA256 = sha(canonicalProof(proof));
      // Only mutable endpoint fields and monotonic profile revision change.
      // Device, account, certificate, CA, original expiry and licensing fields
      // are copied byte-for-byte from the verified current profile.
      const renewedProfile = {...profile, origin:STABLE_DEVELOPMENT_ORIGIN,
        serverCertificateSHA256:stableServerLeafSHA256,tlsTrust:STABLE_TLS_MODE,
        profileRevision:enrollment.profileRevision + 1,profileUpdatedAt:now()};
      for (const key of ['memberScope','installationScope','enrollmentId','clientCertificateSHA256',
        'publicKeyX963SHA256','enrollmentExpiresAt','caDERBase64']) {
        if (renewedProfile[key] !== profile[key]) throw routeError(403, 'IMMUTABLE_IDENTITY_CHANGED');
      }
      stage='renewed_profile_signing';
      const signedProfile = await signWithExistingEnrollmentCA(Buffer.from(JSON.stringify(renewedProfile)));
      stage='challenge_atomic_commit';
      const committed = await challengeStore.consumeAndCommitProfile({challengeId:challenge.challengeId,
        nonceSHA256:proof.nonceSHA256,challengePayloadSHA256:proof.challengePayloadSHA256,
        memberScope:member.id,installationScope:body.installationScope,
        enrollmentId:profile.enrollmentId,clientCertificateSHA256:profile.clientCertificateSHA256,
        publicKeyX963SHA256:profile.publicKeyX963SHA256,deviceProofSHA256,
        expectedProfileRevision:enrollment.profileRevision,expectedProfileSHA256:oldProfileSHA256,
        nextProfileRevision:renewedProfile.profileRevision,
        renewedProfileSHA256:sha(Buffer.from(signedProfile.payloadBase64,'base64')),
        origin:renewedProfile.origin,serverCertificateSHA256:renewedProfile.serverCertificateSHA256,
        tlsTrust:renewedProfile.tlsTrust,enrollmentExpiresAt:profile.enrollmentExpiresAt,now:now()});
      if (committed !== true) throw routeError(409, 'CHALLENGE_REPLAY_OR_PROFILE_REVISION_CONFLICT');
      return respond(200,{schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA + '.response.v1',signedProfile,
        providerRequests:0,paidRequestsAuthorized:0,deviceKeyReplacement:false,clientCertificateReplacement:false});
    } catch (error) {
      const suppliedCode=typeof error?.message==='string'?error.message:'';
      const code=VALIDATION_CODES.has(suppliedCode)?suppliedCode:`${{
        member_authentication:'MEMBER_AUTHORITY_UNAVAILABLE',
        profile_signature_verification:'PROFILE_SIGNATURE_VERIFICATION_FAILED',
        enrollment_lookup:'ENROLLMENT_LOOKUP_FAILED',
        peer_certificate_verification:'PEER_CERTIFICATE_VERIFICATION_FAILED',
        challenge_signing:'ENROLLMENT_CHALLENGE_SIGNING_FAILED',
        challenge_store_insert:'PROFILE_MIGRATION_CHALLENGE_STORE_FAILED',
        phone_proof_validation:'PHONE_PROOF_VALIDATION_FAILED',
        phone_proof_signature_verification:'PHONE_PROOF_SIGNATURE_VERIFICATION_FAILED',
        renewed_profile_signing:'ENROLLMENT_PROFILE_SIGNING_FAILED',
        challenge_atomic_commit:'PROFILE_MIGRATION_ATOMIC_COMMIT_FAILED',
      }[stage]??'MIGRATION_REQUEST_VALIDATION_FAILED'}`;
      const trustedRouteError=VALIDATION_CODES.has(suppliedCode)&&Number.isInteger(error?.status);
      const status=trustedRouteError?error.status:
        code==='PROFILE_MIGRATION_STORE_CONFLICT'?409:
        code==='PROFILE_MIGRATION_STORE_UNAVAILABLE'||code==='PROFILE_MIGRATION_STORE_RESPONSE_INVALID'||
        code.endsWith('_FAILED')||code.endsWith('_UNAVAILABLE')?503:400;
      return respond(status,{schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA + '.error.v1',available:false,
        code,
        providerRequests:0,paidRequestsAuthorized:0});
    }
  };
}

/** Small Node HTTPS adapter for the stable Development gateway. */
export function createEndpointProfileMigrationV1NodeRoute(handler,{maxBytes=32768}={}) {
  if (typeof handler !== 'function' || !Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 65536) {
    throw Error('ENDPOINT_PROFILE_MIGRATION_NODE_ADAPTER_CONFIG_INVALID');
  }
  return async (req,res) => {
    const send=(status,body)=>{if(!res.headersSent){res.writeHead(status,{'Content-Type':'application/json',
      'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}};
    try {
      if(req.method!=='POST'||req.url!==ENDPOINT_PROFILE_MIGRATION_PATH)return send(404,{available:false,code:'NOT_FOUND',providerRequests:0,paidRequestsAuthorized:0});
      if(req.socket?.encrypted!==true)return send(403,{available:false,code:'HTTPS_REQUIRED',providerRequests:0,paidRequestsAuthorized:0});
      const chunks=[];let size=0;
      for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>maxBytes)return send(413,{available:false,code:'REQUEST_TOO_LARGE',providerRequests:0,paidRequestsAuthorized:0});chunks.push(bytes);}
      const headers=new Headers();
      for(const key of ['authorization','content-type','content-length','origin','sec-fetch-mode']){
        const value=req.headers[key];if(typeof value==='string')headers.set(key,value);
      }
      const body=Buffer.concat(chunks);
      const request=new Request('https://golf-dev.soulanova.com'+ENDPOINT_PROFILE_MIGRATION_PATH,
        {method:'POST',headers,body,duplex:'half'});
      const response=await handler({request,tlsPeer:{encrypted:req.socket.encrypted===true,
        authorized:req.socket.authorized===true,peerCertificate:req.socket.getPeerCertificate?.()?.raw}});
      const resultBytes=Buffer.from(await response.arrayBuffer());
      if(resultBytes.length>65536)return send(502,{available:false,code:'RESPONSE_TOO_LARGE',providerRequests:0,paidRequestsAuthorized:0});
      res.writeHead(response.status,Object.fromEntries(response.headers.entries()));res.end(resultBytes);
    }catch{send(500,{available:false,code:'MIGRATION_ADAPTER_FAILURE',providerRequests:0,paidRequestsAuthorized:0});}
  };
}
