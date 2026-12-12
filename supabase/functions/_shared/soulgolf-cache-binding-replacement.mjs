// Development-only cache metadata replacement verifier. No course rows enter
// this module or its result. The caller must load the pin/challenge from the
// server database; neither is accepted from the HTTP request as trusted state.
import {
  createHash,
  createPublicKey,
  verify as verifySignature,
  X509Certificate,
} from 'node:crypto';
import { rootCertificates } from 'node:tls';

export const CACHE_BINDING_REPLACEMENT = Object.freeze({
  permissionSchema: 'soulgolf.device-course-cache-permission.v1',
  acquisitionSchema: 'soulgolf.course-device-cache-acquisition.v1',
  acquisitionSchemaV2: 'soulgolf.course-device-cache-acquisition.v2',
  acquisitionLeafAlgorithm: 'ECDSA-SHA256-TLS-LEAF-V2',
  accessSchema: 'soulgolf.course-cache-access.v1',
  proofSchema: 'soulgolf.device-course-cache-binding-update-proof.v1',
  challengeSchema: 'soulgolf.device-course-cache-binding-update-challenge.v1',
  registrationProofSchema: 'soulgolf.device-course-cache-binding-register-proof.v1',
  registrationChallengeSchema: 'soulgolf.device-course-cache-binding-register-challenge.v1',
  retentionMs: 365 * 24 * 60 * 60 * 1000,
  challengeMaxMs: 120_000,
  maxEnvelopeBytes: 16_384,
});

const SHA256 = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const INSTALL = /^[-A-Za-z0-9_]{1,150}$/;
const PUBLIC_ID = /^[-A-Za-z0-9_:]{1,150}$/;
const DEVELOPMENT_OWNER = '71b11ff0-98a1-4150-8635-af480f17a307';
const fail = code => Object.assign(new Error(code), { code });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const exact = (v, keys) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const strictB64 = value => {
  if (typeof value !== 'string' || value.length > 32768 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw fail('CACHE_REPLACEMENT_BASE64_INVALID');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) throw fail('CACHE_REPLACEMENT_BASE64_INVALID');
  return bytes;
};
const canonical = value => JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])));

// Shared contract for provider identities from signed acquisition/permission
// evidence. This validates syntax only; callers must still verify signatures
// and exact member/device/source binding.
export const isProviderPublicId = value => typeof value === 'string' && PUBLIC_ID.test(value);

function envelopeBytes(envelope) {
  if (!exact(envelope, ['algorithm', 'payloadBase64', 'signatureBase64']) || envelope.algorithm !== 'ECDSA-SHA256') {
    throw fail('CACHE_REPLACEMENT_ENVELOPE_INVALID');
  }
  const payload = strictB64(envelope.payloadBase64);
  const signature = strictB64(envelope.signatureBase64);
  if (!payload.length || payload.length > CACHE_BINDING_REPLACEMENT.maxEnvelopeBytes || !signature.length || signature.length > 256) {
    throw fail('CACHE_REPLACEMENT_ENVELOPE_BOUND');
  }
  return { payload, signature, payloadSHA256: hash(payload) };
}

function parseExactJson(bytes) {
  let text, value;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    value = JSON.parse(text);
  } catch { throw fail('CACHE_REPLACEMENT_JSON_INVALID'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || JSON.stringify(value) !== text) {
    throw fail('CACHE_REPLACEMENT_JSON_NONCANONICAL');
  }
  return value;
}

function verifyCaEnvelope(envelope, ca, expectedSchema) {
  const { payload, signature, payloadSHA256 } = envelopeBytes(envelope);
  let valid = false;
  try { valid = verifySignature('sha256', payload, ca.publicKey, signature); } catch { /* denied below */ }
  if (!valid) throw fail('CACHE_REPLACEMENT_SOURCE_SIGNATURE_INVALID');
  const value = parseExactJson(payload);
  if (value.schemaVersion !== expectedSchema) throw fail('CACHE_REPLACEMENT_SOURCE_SCHEMA_INVALID');
  return { value, payloadSHA256, payloadBytes: payload };
}

// Parse a selected X.509 keyUsage bit without external commands/libraries. A
// missing keyUsage extension is unrestricted by X.509.
function certificateAllowsKeyUsage(der,requiredBit) {
  const read = (bytes, offset) => {
    if (!Buffer.isBuffer(bytes) || offset < 0 || offset + 2 > bytes.length) throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const tag = bytes[offset]; let length = bytes[offset + 1], header = 2;
    if (length & 0x80) {
      const count = length & 0x7f;
      if (!count || count > 4 || offset + 2 + count > bytes.length) throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
      length = 0; header += count;
      for (let i=0;i<count;i++) length = length * 256 + bytes[offset + 2 + i];
      if (length < 128) throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    }
    const start = offset + header, end = start + length;
    if (end > bytes.length) throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    return { tag, start, end, next:end };
  };
  const children = (bytes, container) => {
    const result=[]; let at=container.start;
    while(at<container.end){const item=read(bytes,at);result.push(item);at=item.next;}
    if(at!==container.end)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    return result;
  };
  const oid = bytes => {
    if (!bytes.length) throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const values=[]; let current=0;
    for(const byte of bytes){current=current*128+(byte&0x7f);if((byte&0x80)===0){values.push(current);current=0;}}
    if(current!==0 || values.length===0)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const first=values.shift();const head=first<40?0:first<80?1:2;
    return [head,first-head*40,...values].join('.');
  };
  const outer=read(der,0);
  if(outer.tag!==0x30||outer.next!==der.length)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
  const cert=children(der,outer);
  if(cert.length!==3||cert[0].tag!==0x30)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
  const tbs=children(der,cert[0]);
  const extensionBlock=tbs.find(x=>x.tag===0xa3);
  if(!extensionBlock)return true;
  const wrapped=children(der,extensionBlock);
  if(wrapped.length!==1||wrapped[0].tag!==0x30)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
  for(const ext of children(der,wrapped[0])){
    if(ext.tag!==0x30)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const fields=children(der,ext);if(fields.length<2||fields[0].tag!==0x06)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    if(oid(der.subarray(fields[0].start,fields[0].end))!=='2.5.29.15')continue;
    const octet=fields.at(-1);if(octet.tag!==0x04)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const bitString=read(der.subarray(octet.start,octet.end),0);
    if(bitString.tag!==0x03||bitString.next!==octet.end-octet.start||bitString.end-bitString.start<2)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const unused=der[octet.start+bitString.start];const firstBits=der[octet.start+bitString.start+1];
    if(unused>7)throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');
    const byteIndex=Math.floor(requiredBit/8),bitIndex=requiredBit%8;
    if(byteIndex>=bitString.end-bitString.start-1)return false;
    return (der[octet.start+bitString.start+1+byteIndex] & (0x80 >> bitIndex))!==0;
  }
  return true;
}

function verifyTlsLeafAcquisitionEnvelope(envelope, profile, now, trustedSystemRoots=rootCertificates) {
  if (!exact(envelope,['algorithm','signerCertificateChainDERBase64','payloadBase64','signatureBase64']) ||
      envelope.algorithm !== CACHE_BINDING_REPLACEMENT.acquisitionLeafAlgorithm || !profile ||
      profile.schemaVersion !== 'soulgolf.gps.enrollment.v2' ||
      !['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(profile.allowedSourceClass) || typeof profile.origin !== 'string' ||
      !SHA256.test(profile.serverCertificateSHA256 ?? '')) throw fail('CACHE_REPLACEMENT_TLS_SIGNER_PROFILE_INVALID');
  if(!Array.isArray(envelope.signerCertificateChainDERBase64)||envelope.signerCertificateChainDERBase64.length<1||
     envelope.signerCertificateChainDERBase64.length>5)throw fail('CACHE_REPLACEMENT_TLS_CHAIN_INVALID');
  const chainDER=envelope.signerCertificateChainDERBase64.map(value=>strictB64(value));
  if(chainDER.some(v=>!v.length||v.length>16_384))throw fail('CACHE_REPLACEMENT_TLS_CHAIN_INVALID');
  const leafDER=chainDER[0];
  if(hash(leafDER)!==profile.serverCertificateSHA256)throw fail('CACHE_REPLACEMENT_TLS_SIGNER_PIN_MISMATCH');
  let chain;
  try{chain=chainDER.map(v=>new X509Certificate(v));}catch{throw fail('CACHE_REPLACEMENT_TLS_CERT_INVALID');}
  const leaf=chain[0];
  const origin=new URL(profile.origin);
  const hostnameMatches=origin.protocol==='https:' && (origin.hostname.includes(':')||/^\d{1,3}(?:\.\d{1,3}){3}$/.test(origin.hostname)
    ? leaf.checkIP(origin.hostname)!==undefined
    : leaf.checkHost(origin.hostname)!==undefined);
  if(!hostnameMatches||leaf.ca||
     now<Date.parse(leaf.validFrom)||now>=Date.parse(leaf.validTo)||
     leaf.publicKey.asymmetricKeyType!=='ec'||leaf.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
     !Array.isArray(leaf.keyUsage)||!leaf.keyUsage.includes('1.3.6.1.5.5.7.3.1')||
     !certificateAllowsKeyUsage(leafDER,0))throw fail('CACHE_REPLACEMENT_TLS_CERT_UNTRUSTED');
  let current=leaf, trusted=false;
  for(let i=1;i<chain.length;i++){
    const issuer=chain[i];
    if(!issuer.ca||now<Date.parse(issuer.validFrom)||now>=Date.parse(issuer.validTo)||
       !current.checkIssued(issuer)||!current.verify(issuer.publicKey)||!certificateAllowsKeyUsage(issuer.raw,5))
      throw fail('CACHE_REPLACEMENT_TLS_CHAIN_INVALID');
    current=issuer;
  }
  try{
    for(const pem of trustedSystemRoots){
      const root=new X509Certificate(pem);
      if(root.ca&&now>=Date.parse(root.validFrom)&&now<Date.parse(root.validTo)&&current.checkIssued(root)&&current.verify(root.publicKey)){
        trusted=true;break;
      }
    }
  }catch{throw fail('CACHE_REPLACEMENT_TLS_SYSTEM_ROOTS_UNAVAILABLE');}
  if(!trusted)throw fail('CACHE_REPLACEMENT_TLS_SYSTEM_CHAIN_UNTRUSTED');
  const payload=strictB64(envelope.payloadBase64),signature=strictB64(envelope.signatureBase64);
  if(!payload.length||payload.length>CACHE_BINDING_REPLACEMENT.maxEnvelopeBytes||!signature.length||signature.length>256)
    throw fail('CACHE_REPLACEMENT_ENVELOPE_BOUND');
  let valid=false;try{valid=verifySignature('sha256',payload,leaf.publicKey,signature);}catch{}
  if(!valid)throw fail('CACHE_REPLACEMENT_SOURCE_SIGNATURE_INVALID');
  const value=parseExactJson(payload);
  if(value.schemaVersion!==CACHE_BINDING_REPLACEMENT.acquisitionSchemaV2||value.signerCertificateSHA256!==profile.serverCertificateSHA256)
    throw fail('CACHE_REPLACEMENT_SOURCE_SCHEMA_INVALID');
  return {value,payloadSHA256:hash(payload),payloadBytes:payload};
}

function trustedCa(pin, enrollment, now) {
  if (!pin || pin.source_ca_approved_at == null || pin.source_ca_approved_by !== DEVELOPMENT_OWNER ||
      typeof pin.source_ca_evidence_ref !== 'string' || !pin.source_ca_evidence_ref.trim() ||
      !SHA256.test(pin.source_ca_certificate_sha256 ?? '') || !SHA256.test(pin.source_ca_profile_sha256 ?? '') ||
      !enrollment || pin.member_id !== enrollment.member_id || pin.installation_scope !== enrollment.installation_scope ||
      pin.revoked_at != null || enrollment.revoked_at != null) throw fail('CACHE_REPLACEMENT_CA_PIN_UNAVAILABLE');

  const certDER = strictB64(pin.source_ca_certificate_der_base64);
  if (!certDER.length || hash(certDER) !== pin.source_ca_certificate_sha256) throw fail('CACHE_REPLACEMENT_CA_PIN_DIGEST_MISMATCH');
  let ca;
  try { ca = new X509Certificate(certDER); } catch { throw fail('CACHE_REPLACEMENT_CA_CERT_INVALID'); }
  if (!ca.ca) throw fail('CACHE_REPLACEMENT_CA_CERT_NOT_CA');
  if (now < Date.parse(ca.validFrom)) throw fail('CACHE_REPLACEMENT_CA_CERT_NOT_YET_VALID');
  if (now >= Date.parse(ca.validTo)) throw fail('CACHE_REPLACEMENT_CA_CERT_EXPIRED');
  if (ca.publicKey.asymmetricKeyType !== 'ec' || ca.publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw fail('CACHE_REPLACEMENT_CA_KEY_INVALID');

  // CA provenance is established by a separately owner-approved enrollment
  // pin, then bound to the existing enrolled device profile. Neither profile
  // nor CA DER is supplied by the request.
  const profileEnvelope = {
    algorithm: 'ECDSA-SHA256',
    payloadBase64: pin.source_ca_profile_payload_base64,
    signatureBase64: pin.source_ca_profile_signature_base64,
  };
  const profileEnv = envelopeBytes(profileEnvelope);
  if (profileEnv.payloadSHA256 !== pin.source_ca_profile_sha256) throw fail('CACHE_REPLACEMENT_PROFILE_DIGEST_MISMATCH');
  const profile = verifyCaEnvelope(profileEnvelope, ca, 'soulgolf.gps.enrollment.v2').value;
  if (profile.developmentProjectRef !== 'rhkaerduobytsmezllpe' || profile.caDERBase64 !== pin.source_ca_certificate_der_base64 ||
      profile.memberScope !== enrollment.member_id || profile.installationScope !== enrollment.installation_scope ||
      profile.clientCertificateSHA256 !== enrollment.client_certificate_sha256 ||
      profile.publicKeyX963SHA256 !== enrollment.public_key_x963_sha256 ||
      !Number.isSafeInteger(profile.enrollmentExpiresAt) || now >= profile.enrollmentExpiresAt) {
    throw fail('CACHE_REPLACEMENT_PROFILE_BINDING_INVALID');
  }
  return {ca,profile};
}

function verifyDeviceProof(envelope, enrollment, challenge, now, allowExpiredCommitted = false) {
  const { payload, signature, payloadSHA256 } = envelopeBytes(envelope);
  const proof = parseExactJson(payload);
  const keys = [
    'schemaVersion','canonicalization','purpose','challengeId','challengeNonceSHA256','challengePayloadSHA256',
    'memberScope','installationScope','clientCertificateSHA256','publicId','expectedBindingRevision','idempotencyKeySHA256',
    'sourcePermissionSHA256','sourceAcquisitionSHA256','sourceAccessSHA256','normalizedSHA256','fetchedAt','expiresAt',
    'providerUpdateSequence','entitlementRevision','providerRevision','issuedAt','proofExpiresAt','fullCandidateReadback',
  ];
  if (!exact(proof, keys) || proof.schemaVersion !== CACHE_BINDING_REPLACEMENT.proofSchema ||
      proof.canonicalization !== 'sorted-keys-utf8-v1' || proof.purpose !== CACHE_BINDING_REPLACEMENT.challengeSchema ||
      canonical(proof) !== new TextDecoder().decode(payload) || proof.fullCandidateReadback !== true ||
      !Number.isSafeInteger(proof.expectedBindingRevision) || proof.expectedBindingRevision < 1 ||
      !Number.isSafeInteger(proof.entitlementRevision) || proof.entitlementRevision < 1 ||
      !Number.isSafeInteger(proof.providerRevision) || proof.providerRevision < 1 ||
      !Number.isSafeInteger(proof.fetchedAt) || !Number.isSafeInteger(proof.expiresAt) ||
      !Number.isSafeInteger(proof.providerUpdateSequence) || proof.providerUpdateSequence < 0 ||
      !Number.isSafeInteger(proof.issuedAt) || !Number.isSafeInteger(proof.proofExpiresAt)) {
    throw fail('CACHE_REPLACEMENT_DEVICE_PROOF_SCHEMA_INVALID');
  }
  if (!SHA256.test(challenge.nonce_sha256 ?? '') || proof.challengeId !== challenge.challenge_id ||
      proof.challengeNonceSHA256 !== challenge.nonce_sha256 || proof.challengePayloadSHA256 !== challenge.payload_sha256 ||
      proof.memberScope !== challenge.member_id || proof.installationScope !== challenge.installation_scope ||
      proof.clientCertificateSHA256 !== enrollment.client_certificate_sha256 ||
      proof.publicId !== challenge.public_id || proof.expectedBindingRevision !== challenge.expected_binding_revision ||
      proof.idempotencyKeySHA256 !== challenge.idempotency_key_sha256 ||
      proof.sourcePermissionSHA256 !== challenge.source_permission_sha256 ||
      proof.sourceAcquisitionSHA256 !== challenge.source_acquisition_sha256 ||
      proof.sourceAccessSHA256 !== challenge.source_access_sha256 ||
      proof.normalizedSHA256 !== challenge.normalized_sha256 || proof.entitlementRevision !== challenge.entitlement_revision ||
      proof.providerRevision !== challenge.provider_revision || proof.fetchedAt !== Date.parse(challenge.course_fetched_at) ||
      proof.expiresAt !== Date.parse(challenge.course_expires_at) ||
      proof.providerUpdateSequence !== challenge.provider_update_sequence ||
      proof.issuedAt < Date.parse(challenge.issued_at) || proof.issuedAt > Date.parse(challenge.expires_at) ||
      proof.proofExpiresAt <= proof.issuedAt || (!allowExpiredCommitted && proof.proofExpiresAt <= now) ||
      proof.proofExpiresAt > Date.parse(challenge.expires_at)) {
    throw fail('CACHE_REPLACEMENT_DEVICE_PROOF_BINDING_INVALID');
  }
  const point = strictB64(enrollment.public_key_x963_base64);
  if (point.length !== 65 || point[0] !== 4 || hash(point) !== enrollment.public_key_x963_sha256) throw fail('CACHE_REPLACEMENT_DEVICE_KEY_INVALID');
  const spkiPrefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  let valid = false;
  try {
    const publicKey = createPublicKey({ key: Buffer.concat([spkiPrefix, point]), format: 'der', type: 'spki' });
    valid = verifySignature('sha256', payload, publicKey, signature);
  } catch { /* denied below */ }
  if (!valid) throw fail('CACHE_REPLACEMENT_DEVICE_SIGNATURE_INVALID');
  return { proofSHA256: payloadSHA256 };
}

/** Source-verifier seam for challenge issuance. The pin and enrollment must
 * come from a server-only database read; this function never accepts a
 * caller-asserted verification flag. */
export function verifyDeviceCacheReplacementSources({
  signedPermission, signedAcquisition, signedAccess, trustedEnrollment,
  candidateReadback, trustedSourcePin, trustedEntitlement, currentBinding, authenticatedMemberId, installationScope,
  publicId, now, initialRegistration = false, trustedSystemRoots = rootCertificates,
}) {
  if (!UUID.test(authenticatedMemberId ?? '') || !INSTALL.test(installationScope ?? '') ||
      !PUBLIC_ID.test(publicId ?? '') || !Number.isSafeInteger(now)) throw fail('CACHE_REPLACEMENT_CONTEXT_INVALID');
  const enrollment = trustedEnrollment;
  if (!enrollment || enrollment.member_id !== authenticatedMemberId || enrollment.installation_scope !== installationScope ||
      enrollment.revoked_at != null || Date.parse(enrollment.enrollment_expires_at) <= now ||
      Date.parse(enrollment.certificate_expires_at) <= now) throw fail('CACHE_REPLACEMENT_DEVICE_BINDING_INVALID');
  const sourceTrust = trustedCa(trustedSourcePin, enrollment, now), ca=sourceTrust.ca;
  const permission = verifyCaEnvelope(signedPermission, ca, CACHE_BINDING_REPLACEMENT.permissionSchema);
  const acquisition = signedAcquisition?.algorithm === CACHE_BINDING_REPLACEMENT.acquisitionLeafAlgorithm
    ? verifyTlsLeafAcquisitionEnvelope(signedAcquisition,sourceTrust.profile,now,trustedSystemRoots)
    : verifyCaEnvelope(signedAcquisition, ca, CACHE_BINDING_REPLACEMENT.acquisitionSchema);
  const access = initialRegistration ? null : verifyCaEnvelope(signedAccess, ca, CACHE_BINDING_REPLACEMENT.accessSchema);
  const p = permission.value, a = acquisition.value, x = access?.value;
  const permissionDigest = permission.payloadSHA256;
  const permissionKeys = ['schemaVersion','publicId','memberScope','installationScope','acquisitionPolicySHA256',
    'associationSourceSHA256','nativeIntegrationCommit','endpoint','sourceClass','issuedAt','requestNotBefore',
    'requestNotAfter','maximumRetentionMs','ownerEvidenceRef','termsURL','permittedRepresentation','devicePersistence',
    'serverPersistence','deviceBackup','noAITransfer','paidRequestsAuthorized'];
  const hasAttribution = Object.hasOwn(p, 'attribution') || Object.hasOwn(p, 'attributionSourceEvidenceSHA256');
  const acquisitionKeys=['schemaVersion','publicId','memberScope','installationScope','acquisitionPolicySHA256','associationSourceSHA256',
    'fetchedAt','expiresAt','normalizedSHA256','providerUpdateSequence','representation','issuedAt','permissionSHA256',
    'rawBodySHA256','normalizedPayloadBytes','nativeIntegrationCommit'];
  const expectedAcquisitionKeys=a?.schemaVersion===CACHE_BINDING_REPLACEMENT.acquisitionSchemaV2
    ? [...acquisitionKeys,'signerCertificateSHA256'] : acquisitionKeys;
  if (!exact(p, hasAttribution ? [...permissionKeys,'attribution','attributionSourceEvidenceSHA256'] : permissionKeys) ||
      !exact(a, expectedAcquisitionKeys) ||
      ![CACHE_BINDING_REPLACEMENT.acquisitionSchema,CACHE_BINDING_REPLACEMENT.acquisitionSchemaV2].includes(a?.schemaVersion) ||
      (!initialRegistration && !exact(x, ['schemaVersion','publicId','memberScope','installationScope','sequence','providerUpdateSequence','checkedAt',
        'validUntil','subscriptionActive','accountActive','memberActive']))) throw fail('CACHE_REPLACEMENT_SOURCE_SCHEMA_INVALID');
  if (!exact(candidateReadback, ['schemaVersion','fetchedAt','expiresAt','providerUpdateSequence','normalizedSHA256']) ||
      candidateReadback.schemaVersion !== 'soulgolf.course-device-cache-record.v1' ||
      !Number.isSafeInteger(candidateReadback.fetchedAt) || !Number.isSafeInteger(candidateReadback.expiresAt) ||
      !Number.isSafeInteger(candidateReadback.providerUpdateSequence) || candidateReadback.providerUpdateSequence < 0 ||
      !SHA256.test(candidateReadback.normalizedSHA256 ?? '')) throw fail('CACHE_REPLACEMENT_READBACK_SCHEMA_INVALID');
  if (p.memberScope !== authenticatedMemberId || p.installationScope !== installationScope || p.publicId !== publicId ||
      p.sourceClass !== 'STRACKA_INTERNAL' || p.endpoint !== '/courses/getCourseGroupDetail' ||
      p.permittedRepresentation !== 'soulgolf.complete-course-normalized.v1' || p.maximumRetentionMs !== CACHE_BINDING_REPLACEMENT.retentionMs ||
      p.ownerEvidenceRef !== 'OWNER-DEVICE-CACHE-SECTION1-20261119' ||
      p.termsURL !== 'https://golfintelligence.com/terms-of-use/' ||
      !SHA256.test(p.acquisitionPolicySHA256 ?? '') || !SHA256.test(p.associationSourceSHA256 ?? '') ||
      !/^[a-f0-9]{40}$/.test(p.nativeIntegrationCommit ?? '') ||
      !Number.isSafeInteger(p.issuedAt) || !Number.isSafeInteger(p.requestNotBefore) || !Number.isSafeInteger(p.requestNotAfter) ||
      p.requestNotBefore < p.issuedAt || p.requestNotAfter <= p.requestNotBefore || p.requestNotAfter-p.requestNotBefore > 30*60*1000 ||
      p.serverPersistence !== false || p.devicePersistence !== true || p.deviceBackup !== false ||
      p.noAITransfer !== true || p.paidRequestsAuthorized !== 0 ||
      (hasAttribution && (!p.attribution || typeof p.attribution !== 'object' || Array.isArray(p.attribution) ||
        !exact(p.attribution,['providerName','disclosure']) || typeof p.attribution.providerName !== 'string' ||
        p.attribution.providerName.length < 1 || p.attribution.providerName.length > 150 ||
        typeof p.attribution.disclosure !== 'string' || p.attribution.disclosure.length < 1 || p.attribution.disclosure.length > 300 ||
        /[\u0000-\u001f\u007f]/.test(p.attribution.providerName+p.attribution.disclosure) ||
        !SHA256.test(p.attributionSourceEvidenceSHA256 ?? ''))) ||
      a.publicId !== publicId || a.memberScope !== authenticatedMemberId || a.installationScope !== installationScope ||
      a.permissionSHA256 !== permissionDigest || a.acquisitionPolicySHA256 !== p.acquisitionPolicySHA256 ||
      a.associationSourceSHA256 !== p.associationSourceSHA256 || a.representation !== p.permittedRepresentation ||
      !SHA256.test(a.normalizedSHA256 ?? '') || !Number.isSafeInteger(a.fetchedAt) || a.fetchedAt < p.requestNotBefore ||
      a.fetchedAt >= p.requestNotAfter || a.expiresAt !== a.fetchedAt + CACHE_BINDING_REPLACEMENT.retentionMs ||
      (initialRegistration && a.expiresAt <= now) ||
      !Number.isSafeInteger(a.providerUpdateSequence) || a.providerUpdateSequence < 0 || !Number.isSafeInteger(a.issuedAt) ||
      a.issuedAt < a.fetchedAt || a.issuedAt >= p.requestNotAfter || !SHA256.test(a.rawBodySHA256 ?? '') ||
      !Number.isSafeInteger(a.normalizedPayloadBytes) || a.normalizedPayloadBytes < 1 || a.normalizedPayloadBytes > 16*1024*1024 ||
      a.nativeIntegrationCommit !== p.nativeIntegrationCommit ||
      candidateReadback.fetchedAt !== a.fetchedAt || candidateReadback.expiresAt !== a.expiresAt ||
      candidateReadback.providerUpdateSequence !== a.providerUpdateSequence || candidateReadback.normalizedSHA256 !== a.normalizedSHA256 ||
      (!initialRegistration && (x.publicId !== publicId || x.memberScope !== authenticatedMemberId || x.installationScope !== installationScope ||
        x.providerUpdateSequence !== a.providerUpdateSequence || !Number.isSafeInteger(x.sequence) ||
        !Number.isSafeInteger(x.checkedAt) || x.checkedAt > now || !Number.isSafeInteger(x.validUntil) || x.validUntil <= now ||
        x.subscriptionActive !== true || x.accountActive !== true || x.memberActive !== true)) ||
      !trustedEntitlement || trustedEntitlement.memberId !== authenticatedMemberId || trustedEntitlement.active !== true ||
      (initialRegistration && trustedEntitlement.providerActive !== true) ||
      !Number.isSafeInteger(trustedEntitlement.revision) || trustedEntitlement.revision < 1 ||
      (!initialRegistration && x.sequence < trustedEntitlement.revision) || !Number.isSafeInteger(trustedEntitlement.accessUntil) ||
      trustedEntitlement.accessUntil <= now || (!initialRegistration && x.validUntil > trustedEntitlement.accessUntil) ||
      !Number.isSafeInteger(trustedEntitlement.providerRevision) || trustedEntitlement.providerRevision < 1) {
    throw fail('CACHE_REPLACEMENT_SOURCE_BINDING_INVALID');
  }
  if (initialRegistration && currentBinding != null) throw fail('CACHE_REGISTRATION_BINDING_ALREADY_EXISTS');
  if (!initialRegistration && (!currentBinding || currentBinding.member_id !== authenticatedMemberId || currentBinding.installation_scope !== installationScope ||
      currentBinding.public_id !== publicId || currentBinding.revoked_at != null ||
      !Number.isSafeInteger(currentBinding.binding_revision) || currentBinding.binding_revision < 1 ||
      Date.parse(currentBinding.course_expires_at) <= now)) throw fail('CACHE_REPLACEMENT_CURRENT_BINDING_INVALID');
  return Object.freeze({ memberId:authenticatedMemberId, installationScope, publicId,
    sourcePermissionSHA256:permissionDigest, sourceAcquisitionSHA256:acquisition.payloadSHA256,
    sourceAccessSHA256:access?.payloadSHA256 ?? null, normalizedSHA256:a.normalizedSHA256,
    fetchedAt:a.fetchedAt, expiresAt:a.expiresAt, providerUpdateSequence:a.providerUpdateSequence,
    sourceAccessValidUntil:initialRegistration ? trustedEntitlement.accessUntil : x.validUntil, entitlementRevision:trustedEntitlement.revision,
    providerRevision:trustedEntitlement.providerRevision, providerRequests:0 });
}

/** First-registration source verifier: no prior signed access envelope or
 * binding exists. Entitlement/provider state and the approved source pin are
 * loaded server-side; course readback remains the exact signed acquisition. */
export function verifyDeviceCacheRegistrationSources(input) {
  return verifyDeviceCacheReplacementSources({ ...input, signedAccess:null, currentBinding:null, initialRegistration:true });
}

function verifyDeviceRegistrationProof(envelope, enrollment, challenge, now, allowExpiredCommitted = false) {
  const { payload, signature, payloadSHA256 } = envelopeBytes(envelope);
  const proof = parseExactJson(payload);
  const keys = ['schemaVersion','canonicalization','purpose','challengeId','challengeNonceSHA256','challengePayloadSHA256',
    'memberScope','installationScope','clientCertificateSHA256','publicId','expectedBindingRevision','idempotencyKeySHA256',
    'sourcePermissionSHA256','sourceAcquisitionSHA256','normalizedSHA256','fetchedAt','expiresAt','providerUpdateSequence',
    'entitlementRevision','providerRevision','issuedAt','proofExpiresAt','fullCandidateReadback'];
  if (!exact(proof, keys) || proof.schemaVersion !== CACHE_BINDING_REPLACEMENT.registrationProofSchema ||
      proof.canonicalization !== 'sorted-keys-utf8-v1' || proof.purpose !== CACHE_BINDING_REPLACEMENT.registrationChallengeSchema ||
      canonical(proof) !== new TextDecoder().decode(payload) || proof.fullCandidateReadback !== true ||
      proof.expectedBindingRevision !== 0 || !Number.isSafeInteger(proof.entitlementRevision) || proof.entitlementRevision < 1 ||
      !Number.isSafeInteger(proof.providerRevision) || proof.providerRevision < 1 ||
      !Number.isSafeInteger(proof.fetchedAt) || !Number.isSafeInteger(proof.expiresAt) ||
      !Number.isSafeInteger(proof.providerUpdateSequence) || proof.providerUpdateSequence < 0 ||
      !Number.isSafeInteger(proof.issuedAt) || !Number.isSafeInteger(proof.proofExpiresAt)) {
    throw fail('CACHE_REGISTRATION_PROOF_SCHEMA_INVALID');
  }
  if (!SHA256.test(challenge.nonce_sha256 ?? '') || proof.challengeId !== challenge.challenge_id ||
      proof.challengeNonceSHA256 !== challenge.nonce_sha256 || proof.challengePayloadSHA256 !== challenge.payload_sha256 ||
      proof.memberScope !== challenge.member_id || proof.installationScope !== challenge.installation_scope ||
      proof.clientCertificateSHA256 !== enrollment.client_certificate_sha256 || proof.publicId !== challenge.public_id ||
      proof.expectedBindingRevision !== challenge.expected_binding_revision || challenge.expected_binding_revision !== 0 ||
      proof.idempotencyKeySHA256 !== challenge.idempotency_key_sha256 ||
      proof.sourcePermissionSHA256 !== challenge.source_permission_sha256 ||
      proof.sourceAcquisitionSHA256 !== challenge.source_acquisition_sha256 ||
      proof.normalizedSHA256 !== challenge.normalized_sha256 || proof.entitlementRevision !== challenge.entitlement_revision ||
      proof.providerRevision !== challenge.provider_revision || proof.fetchedAt !== Date.parse(challenge.course_fetched_at) ||
      proof.expiresAt !== Date.parse(challenge.course_expires_at) || proof.providerUpdateSequence !== challenge.provider_update_sequence ||
      proof.issuedAt < Date.parse(challenge.issued_at) || proof.issuedAt > Date.parse(challenge.expires_at) ||
      proof.proofExpiresAt <= proof.issuedAt || (!allowExpiredCommitted && proof.proofExpiresAt <= now) ||
      proof.proofExpiresAt > Date.parse(challenge.expires_at)) throw fail('CACHE_REGISTRATION_PROOF_BINDING_INVALID');
  const point = strictB64(enrollment.public_key_x963_base64);
  if (point.length !== 65 || point[0] !== 4 || hash(point) !== enrollment.public_key_x963_sha256) throw fail('CACHE_REGISTRATION_DEVICE_KEY_INVALID');
  const spkiPrefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  let valid = false;
  try { valid = verifySignature('sha256', payload, createPublicKey({
    key:Buffer.concat([spkiPrefix,point]), format:'der', type:'spki' }), signature); } catch { /* deny below */ }
  if (!valid) throw fail('CACHE_REGISTRATION_DEVICE_SIGNATURE_INVALID');
  return { proofSHA256:payloadSHA256 };
}

export function verifyDeviceCacheRegistrationEvidence({ signedPermission, signedAcquisition, deviceProof,
  trustedEnrollment, trustedSourcePin, trustedEntitlement, trustedChallenge, authenticatedMemberId,
  installationScope, publicId, now }) {
  const challenge = trustedChallenge;
  if (!challenge || challenge.schema_version !== CACHE_BINDING_REPLACEMENT.registrationChallengeSchema ||
      challenge.member_id !== authenticatedMemberId || challenge.installation_scope !== installationScope ||
      challenge.public_id !== publicId || challenge.expected_binding_revision !== 0 ||
      Date.parse(challenge.expires_at) <= now || Date.parse(challenge.issued_at) > now) throw fail('CACHE_REGISTRATION_CHALLENGE_INVALID');
  const sources = verifyDeviceCacheRegistrationSources({ signedPermission, signedAcquisition,
    candidateReadback:{ schemaVersion:'soulgolf.course-device-cache-record.v1',
      fetchedAt:Date.parse(challenge.course_fetched_at), expiresAt:Date.parse(challenge.course_expires_at),
      providerUpdateSequence:challenge.provider_update_sequence, normalizedSHA256:challenge.normalized_sha256 },
    trustedEnrollment, trustedSourcePin, trustedEntitlement, authenticatedMemberId, installationScope, publicId, now });
  if (sources.sourcePermissionSHA256 !== challenge.source_permission_sha256 ||
      sources.sourceAcquisitionSHA256 !== challenge.source_acquisition_sha256 ||
      sources.normalizedSHA256 !== challenge.normalized_sha256 || sources.fetchedAt !== Date.parse(challenge.course_fetched_at) ||
      sources.expiresAt !== Date.parse(challenge.course_expires_at) || sources.providerUpdateSequence !== challenge.provider_update_sequence ||
      sources.entitlementRevision !== challenge.entitlement_revision || sources.providerRevision !== challenge.provider_revision ||
      !SHA256.test(challenge.idempotency_key_sha256 ?? '') || !SHA256.test(challenge.payload_sha256 ?? '')) {
    throw fail('CACHE_REGISTRATION_SOURCE_BINDING_INVALID');
  }
  const proof = verifyDeviceRegistrationProof(deviceProof, trustedEnrollment, challenge, now, challenge.consumed_at != null);
  if (challenge.consumed_at != null) {
    if (!Number.isSafeInteger(challenge.committed_binding_revision) || challenge.committed_binding_revision !== 1 ||
        challenge.device_proof_sha256 !== proof.proofSHA256) throw fail('CACHE_REGISTRATION_IDEMPOTENCY_CONFLICT');
  }
  return Object.freeze({ memberId:authenticatedMemberId, installationScope, publicId,
    expectedBindingRevision:0, alreadyCommitted:challenge.consumed_at != null,
    sourcePermissionSHA256:sources.sourcePermissionSHA256, sourceAcquisitionSHA256:sources.sourceAcquisitionSHA256,
    normalizedSHA256:sources.normalizedSHA256, fetchedAt:sources.fetchedAt, expiresAt:sources.expiresAt,
    providerUpdateSequence:sources.providerUpdateSequence, entitlementRevision:sources.entitlementRevision,
    providerRevision:sources.providerRevision, challengeId:challenge.challenge_id, challengeNonceSHA256:challenge.nonce_sha256,
    idempotencyKeySHA256:challenge.idempotency_key_sha256, deviceProofSHA256:proof.proofSHA256,
    serverCoursePayloadPersistence:false, providerRequests:0 });
}

/**
 * Verifies exact source-envelope bytes, independently pinned CA/profile
 * provenance, current member/device/source bindings, and the device-signed
 * complete local V2 readback claim. `trusted*` arguments must be loaded by the
 * server adapter, not copied from request JSON. Returns digest-only metadata.
 */
export function verifyDeviceCacheReplacementEvidence({
  signedPermission, signedAcquisition, signedAccess, deviceProof,
  trustedEnrollment, trustedSourcePin, trustedEntitlement, trustedChallenge, currentBinding,
  authenticatedMemberId, installationScope, publicId, now,
}) {
  const challenge = trustedChallenge;
  // Once the CAS receipt is committed, a retry is a read-only receipt recovery.
  // Its short-lived source-access envelope may have expired; do not require a
  // new authorization window to recover the already committed result. The
  // enrolled device signature, exact receipt digest and current active binding
  // must still match, and the current authenticated context is reloaded by the
  // caller before reaching this branch.
  if (challenge?.consumed_at != null) {
    if (!trustedEnrollment || trustedEnrollment.member_id !== authenticatedMemberId ||
        trustedEnrollment.installation_scope !== installationScope || trustedEnrollment.revoked_at != null ||
        Date.parse(trustedEnrollment.enrollment_expires_at) <= now || Date.parse(trustedEnrollment.certificate_expires_at) <= now ||
        challenge.member_id !== authenticatedMemberId || challenge.installation_scope !== installationScope ||
        challenge.public_id !== publicId || !Number.isSafeInteger(challenge.committed_binding_revision) ||
        currentBinding?.member_id !== authenticatedMemberId || currentBinding?.installation_scope !== installationScope ||
        currentBinding?.public_id !== publicId || currentBinding?.revoked_at != null ||
        currentBinding?.binding_revision !== challenge.committed_binding_revision ||
        currentBinding?.source_permission_sha256 !== challenge.source_permission_sha256 ||
        currentBinding?.source_acquisition_sha256 !== challenge.source_acquisition_sha256 ||
        currentBinding?.normalized_sha256 !== challenge.normalized_sha256 ||
        currentBinding?.provider_update_sequence !== challenge.provider_update_sequence ||
        Date.parse(currentBinding?.course_fetched_at) !== Date.parse(challenge.course_fetched_at) ||
        Date.parse(currentBinding?.course_expires_at) !== Date.parse(challenge.course_expires_at)) {
      throw fail('CACHE_REPLACEMENT_IDEMPOTENCY_CONFLICT');
    }
    const proof = verifyDeviceProof(deviceProof, trustedEnrollment, challenge, now, true);
    if (challenge.device_proof_sha256 !== proof.proofSHA256) throw fail('CACHE_REPLACEMENT_IDEMPOTENCY_CONFLICT');
    return Object.freeze({ memberId:authenticatedMemberId, installationScope, publicId,
      expectedBindingRevision:challenge.expected_binding_revision, alreadyCommitted:true,
      sourcePermissionSHA256:challenge.source_permission_sha256, sourceAcquisitionSHA256:challenge.source_acquisition_sha256,
      sourceAccessSHA256:challenge.source_access_sha256, normalizedSHA256:challenge.normalized_sha256,
      fetchedAt:Date.parse(challenge.course_fetched_at), expiresAt:Date.parse(challenge.course_expires_at),
      providerUpdateSequence:challenge.provider_update_sequence, entitlementRevision:challenge.entitlement_revision,
      providerRevision:challenge.provider_revision, challengeId:challenge.challenge_id,
      challengeNonceSHA256:challenge.nonce_sha256, idempotencyKeySHA256:challenge.idempotency_key_sha256,
      deviceProofSHA256:proof.proofSHA256, serverCoursePayloadPersistence:false, providerRequests:0 });
  }
  const sources = verifyDeviceCacheReplacementSources({ signedPermission, signedAcquisition, signedAccess,
    candidateReadback:challenge ? { schemaVersion:'soulgolf.course-device-cache-record.v1',
      fetchedAt:Date.parse(challenge.course_fetched_at), expiresAt:Date.parse(challenge.course_expires_at),
      providerUpdateSequence:challenge.provider_update_sequence, normalizedSHA256:challenge.normalized_sha256 } : null,
    trustedEnrollment, trustedSourcePin, trustedEntitlement, currentBinding, authenticatedMemberId, installationScope, publicId, now });
  const enrollment = trustedEnrollment, acquisition = { payloadSHA256:sources.sourceAcquisitionSHA256, value:{
    normalizedSHA256:sources.normalizedSHA256, fetchedAt:sources.fetchedAt, expiresAt:sources.expiresAt,
    providerUpdateSequence:sources.providerUpdateSequence } }, permissionDigest = sources.sourcePermissionSHA256;
  const access = { payloadSHA256:sources.sourceAccessSHA256 };
  const alreadyCommitted = false;
  if (!challenge || challenge.schema_version !== CACHE_BINDING_REPLACEMENT.challengeSchema || challenge.member_id !== authenticatedMemberId ||
      challenge.installation_scope !== installationScope || challenge.public_id !== publicId ||
      Date.parse(challenge.expires_at) <= now || Date.parse(challenge.issued_at) > now ||
      (!alreadyCommitted && challenge.expected_binding_revision !== currentBinding.binding_revision) ||
      (alreadyCommitted && challenge.expected_binding_revision + 1 !== currentBinding.binding_revision) ||
      challenge.source_permission_sha256 !== permissionDigest || challenge.source_acquisition_sha256 !== acquisition.payloadSHA256 ||
      challenge.source_access_sha256 !== access.payloadSHA256 || challenge.normalized_sha256 !== acquisition.value.normalizedSHA256 ||
      challenge.entitlement_revision !== trustedEntitlement.revision || challenge.provider_revision !== trustedEntitlement.providerRevision ||
      Date.parse(challenge.course_fetched_at) !== acquisition.value.fetchedAt || Date.parse(challenge.course_expires_at) !== acquisition.value.expiresAt ||
      challenge.provider_update_sequence !== acquisition.value.providerUpdateSequence || !SHA256.test(challenge.idempotency_key_sha256 ?? '') ||
      !SHA256.test(challenge.payload_sha256 ?? '')) throw fail('CACHE_REPLACEMENT_CHALLENGE_BINDING_INVALID');
  const proof = verifyDeviceProof(deviceProof, enrollment, challenge, now);
  if (alreadyCommitted) {
    if (currentBinding.binding_revision !== challenge.expected_binding_revision + 1 ||
        challenge.committed_binding_revision !== currentBinding.binding_revision ||
        challenge.device_proof_sha256 !== proof.proofSHA256 ||
        currentBinding.source_permission_sha256 !== challenge.source_permission_sha256 ||
        currentBinding.source_acquisition_sha256 !== challenge.source_acquisition_sha256 ||
        currentBinding.normalized_sha256 !== challenge.normalized_sha256 ||
        currentBinding.provider_update_sequence !== challenge.provider_update_sequence) {
      throw fail('CACHE_REPLACEMENT_IDEMPOTENCY_CONFLICT');
    }
  } else if (currentBinding.binding_revision !== challenge.expected_binding_revision ||
      acquisition.value.providerUpdateSequence <= currentBinding.provider_update_sequence) {
    throw fail('CACHE_REPLACEMENT_CURRENT_BINDING_STALE');
  }
  return Object.freeze({
    memberId: authenticatedMemberId,
    installationScope,
    publicId,
    expectedBindingRevision: challenge.expected_binding_revision,
    alreadyCommitted,
    sourcePermissionSHA256: permissionDigest,
    sourceAcquisitionSHA256: acquisition.payloadSHA256,
    sourceAccessSHA256: access.payloadSHA256,
    normalizedSHA256: acquisition.value.normalizedSHA256,
    fetchedAt: acquisition.value.fetchedAt,
    expiresAt: acquisition.value.expiresAt,
    providerUpdateSequence: acquisition.value.providerUpdateSequence,
    entitlementRevision:trustedEntitlement.revision,
    providerRevision:trustedEntitlement.providerRevision,
    challengeId: challenge.challenge_id,
    challengeNonceSHA256: challenge.nonce_sha256,
    idempotencyKeySHA256: challenge.idempotency_key_sha256,
    deviceProofSHA256: proof.proofSHA256,
    serverCoursePayloadPersistence: false,
    providerRequests: 0,
  });
}
