// Optional host-RAM provenance for one already authorized direct response. No API or disk IO.
// The old V3 response body/authority is unchanged; only the separate cache authority can persist.
import {createHash,sign,verify,X509Certificate,createPrivateKey} from 'node:crypto';
import {signedMetadata,verifySignedMetadata} from './development-enrollment-v2.mjs';
import {verifyDeviceCachePermission,verifyDeviceCacheAccess,createDeviceCacheRecord} from './course-device-cache-authority.mjs';
import {withGPSRepresentation} from './gps-response-representation.mjs';
import {normalizeCompleteCourse} from './complete-course-normalize.mjs';
import {reviewedCourse} from './reviewed-course-registry.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export const DEVICE_CACHE_ACQUISITION_HEADER='X-SoulGolf-Device-Cache-Acquisition';
export const DEVICE_CACHE_ACQUISITION_TLS_LEAF_V2='soulgolf.course-device-cache-acquisition.v2';
export const DEVICE_CACHE_ACQUISITION_TLS_LEAF_ALGORITHM='ECDSA-SHA256-TLS-LEAF-V2';
export function parseTLSLeafCertificateChain(certificateBytes){
 if(!Buffer.isBuffer(certificateBytes)||certificateBytes.length<256||certificateBytes.length>32768)throw Error('CACHE_TLS_LEAF_SIGNER_UNAVAILABLE');
 const pem=certificateBytes.toString('ascii'),blocks=[...pem.matchAll(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)].map(m=>Buffer.from(m[0]+'\n'));
 const chain=blocks.length?blocks.map(p=>new X509Certificate(p).raw):[new X509Certificate(certificateBytes).raw];
 if(chain.length>5)throw Error('CACHE_TLS_CERTIFICATE_CHAIN_BOUND');return chain;
}
export function validateTLSLeafAcquisitionSigner({tlsLeafCertificateDER,tlsLeafPrivateKey,expectedHost='golf-dev.soulanova.com',expectedProfileCertificateSHA256,now=Date.now()}={}){
 if(!Buffer.isBuffer(tlsLeafPrivateKey)||tlsLeafPrivateKey.length<32||tlsLeafPrivateKey.length>8192)throw Error('CACHE_TLS_LEAF_SIGNER_UNAVAILABLE');
 const chain=parseTLSLeafCertificateChain(tlsLeafCertificateDER),leaf=new X509Certificate(chain[0]),key=createPrivateKey(tlsLeafPrivateKey);
 if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1'||leaf.publicKey.asymmetricKeyType!=='ec'||leaf.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||!leaf.checkHost(expectedHost)||Date.parse(leaf.validFrom)>now||Date.parse(leaf.validTo)<=now||leaf.ca)throw Error('CACHE_TLS_LEAF_CERTIFICATE_INVALID');
 if(typeof expectedProfileCertificateSHA256!=='string'||sha(leaf.raw)!==expectedProfileCertificateSHA256)throw Error('CACHE_TLS_LEAF_PROFILE_PIN_MISMATCH');
 const probe=Buffer.from('soulgolf-cache-acquisition-tls-leaf-v2');if(!verify('sha256',probe,leaf.publicKey,sign('sha256',probe,key)))throw Error('CACHE_TLS_LEAF_KEY_MISMATCH');
 return Object.freeze({certificateChainDER:chain,certificateDER:leaf.raw,certificateSHA256:sha(leaf.raw)});
}
const ACQUISITION_KEYS=['schemaVersion','publicId','memberScope','installationScope','acquisitionPolicySHA256','associationSourceSHA256','nativeIntegrationCommit','fetchedAt','expiresAt','providerUpdateSequence','issuedAt','normalizedSHA256','representation','permissionSHA256','rawBodySHA256','normalizedPayloadBytes'];
function deriveDeviceCacheAcquisition({rawBytes,signedPermission,independentlyPinnedCA,coursePolicy,coursePolicySHA256,fetchedAt,trustedAccountState=null,providerResponseAuthorization=null,now=Date.now()}){
 const p=verifyDeviceCachePermission(signedPermission,independentlyPinnedCA),c=coursePolicy;
 const state=trustedAccountState;
 const providerResponseValid=providerResponseAuthorization?.schemaVersion==='soulgolf.provider-course-response-authorization.v1'&&
  providerResponseAuthorization.publicId===p.publicId&&providerResponseAuthorization.coursePolicySHA256===coursePolicySHA256&&
  providerResponseAuthorization.endpoint==='/courses/getCourseGroupDetail'&&providerResponseAuthorization.httpStatus===200&&
  Number.isSafeInteger(providerResponseAuthorization.providerAuthenticationAt)&&providerResponseAuthorization.providerAuthenticationAt<=fetchedAt&&
  Number.isSafeInteger(providerResponseAuthorization.providerTokenExpiresAt)&&providerResponseAuthorization.providerTokenExpiresAt>fetchedAt&&
  providerResponseAuthorization.requestAt===fetchedAt&&Number.isSafeInteger(providerResponseAuthorization.responseAt)&&
  providerResponseAuthorization.responseAt>=fetchedAt&&providerResponseAuthorization.responseAt<=now;
 // On a fresh live detail response the provider has authenticated the account
 // and returned the licensed course for this request. This is sufficient to
 // create the initial device acquisition receipt; it must not depend on an
 // expired status record for the historical cache being replaced. The
 // provider update sequence starts at 0 until registration establishes the
 // new device binding. Existing trusted account state remains accepted for
 // explicitly configured subsequent updates.
 const providerUpdateSequence=state?.providerUpdateSequence??(providerResponseValid?0:null);
 if(!Buffer.isBuffer(rawBytes)||rawBytes.length>8*1024*1024||c?.publicId!==p.publicId||coursePolicySHA256!==p.acquisitionPolicySHA256||c.binding?.memberScope!==p.memberScope||c.binding?.installationScope!==p.installationScope||c.review?.nativeIntegrationCommit!==p.nativeIntegrationCommit||c.review?.associationSourceSHA256!==p.associationSourceSHA256||!Number.isSafeInteger(now)||now<fetchedAt||now>=p.requestNotAfter||
    !Number.isSafeInteger(providerUpdateSequence)||providerUpdateSequence<0||
    (state===null&&!providerResponseValid)||
    (state!==null&&(state.schemaVersion!=='soulgolf.course-cache-account-state.v1'||state.publicId!==p.publicId||state.memberScope!==p.memberScope||state.installationScope!==p.installationScope||
    !Number.isSafeInteger(state.reviewedAt)||state.reviewedAt>now||!Number.isSafeInteger(state.validUntil)||state.validUntil<=now||
    !Number.isSafeInteger(state.sequence)||state.sequence<0||state.subscriptionActive!==true||state.accountActive!==true||state.memberActive!==true||typeof state.evidenceRef!=='string'||!state.evidenceRef.trim())))throw Error('CACHE_VERIFIED_ACQUISITION_BINDING');
 const record=createDeviceCacheRecord(p,{fetchedAt,normalizedSHA256:'0'.repeat(64),providerUpdateSequence});
 // Bounds come from independent reviewed registry, never provider JSON or caller JS.
 const options={expectedPublicId:p.publicId,bounds:reviewedCourse(p.publicId).bounds},raw=JSON.parse(rawBytes.toString('utf8'));
 const normalized=withGPSRepresentation(raw,decoded=>normalizeCompleteCourse(decoded,decoded.gpsItems,options));
 const normalizedBytes=Buffer.from(JSON.stringify(normalized));if(normalizedBytes.length>16*1024*1024){normalizedBytes.fill(0);throw Error('CACHE_NORMALIZED_PAYLOAD_BOUND');}
 record.normalizedSHA256=sha(normalizedBytes);
 const acquisition={...record,schemaVersion:'soulgolf.device-course-cache-acquisition.v1',issuedAt:now,permissionSHA256:sha(Buffer.from(signedPermission.payloadBase64,'base64')),rawBodySHA256:sha(rawBytes),normalizedPayloadBytes:normalizedBytes.length,nativeIntegrationCommit:p.nativeIntegrationCommit};
 return {acquisition,normalizedBytes,normalizedSHA256:record.normalizedSHA256};
}
const same=(a,b)=>JSON.stringify(Object.fromEntries(Object.keys(a??{}).sort().map(k=>[k,a[k]])))===JSON.stringify(Object.fromEntries(Object.keys(b??{}).sort().map(k=>[k,b[k]])));
export function prepareDeviceCacheAcquisition(input){
 const derived=deriveDeviceCacheAcquisition(input);
 try{return {signedAcquisition:signedMetadata(derived.acquisition,input.caPrivateKey),normalizedBytes:derived.normalizedBytes,normalizedSHA256:derived.normalizedSHA256};}
 catch(e){derived.normalizedBytes.fill(0);throw e;}
}
/** Stable Development gateway variant. The existing CA-signed permission is
 * unchanged; only the post-fetch acquisition receipt is signed by the exact
 * TLS leaf key already used by this HTTPS listener. No enrollment CA private
 * key is loaded or transferred to the stable host. */
export function prepareDeviceCacheAcquisitionTLSLeafV2({tlsLeafCertificateDER,tlsLeafPrivateKey,expectedProfileCertificateSHA256,...input}){
 const {certificateChainDER,certificateDER,certificateSHA256}=validateTLSLeafAcquisitionSigner({tlsLeafCertificateDER,tlsLeafPrivateKey,expectedProfileCertificateSHA256,now:input.now??Date.now()}),leaf=new X509Certificate(certificateDER),key=createPrivateKey(tlsLeafPrivateKey);
 const derived=deriveDeviceCacheAcquisition(input),acquisition={...derived.acquisition,schemaVersion:DEVICE_CACHE_ACQUISITION_TLS_LEAF_V2,signerCertificateSHA256:certificateSHA256};
 try{const payload=Buffer.from(JSON.stringify(acquisition));if(payload.length>16384)throw Error('CACHE_RECEIPT_BOUND');const signedAcquisition={algorithm:DEVICE_CACHE_ACQUISITION_TLS_LEAF_ALGORITHM,signerCertificateChainDERBase64:certificateChainDER.map(v=>v.toString('base64')),payloadBase64:payload.toString('base64'),signatureBase64:sign('sha256',payload,key).toString('base64')};return {signedAcquisition,normalizedBytes:derived.normalizedBytes,normalizedSHA256:derived.normalizedSHA256};}
 catch(e){derived.normalizedBytes.fill(0);throw e;}
}
/** Service-side readback: enforce the configured listener leaf, exact envelope,
 * canonical payload bytes and all acquisition claims before returning metadata. */
export function verifyDeviceCacheAcquisitionTLSLeafV2(envelope,{tlsLeafCertificateDER,expectedProfileCertificateSHA256,now=Date.now()}={}){
 const keys=['algorithm','signerCertificateChainDERBase64','payloadBase64','signatureBase64'].sort();
 if(!envelope||JSON.stringify(Object.keys(envelope).sort())!==JSON.stringify(keys)||envelope.algorithm!==DEVICE_CACHE_ACQUISITION_TLS_LEAF_ALGORITHM||!Array.isArray(envelope.signerCertificateChainDERBase64)||envelope.signerCertificateChainDERBase64.length<1||envelope.signerCertificateChainDERBase64.length>5||envelope.signerCertificateChainDERBase64.some(v=>typeof v!=='string'||v.length>12000)||typeof envelope.payloadBase64!=='string'||envelope.payloadBase64.length>24000||typeof envelope.signatureBase64!=='string'||envelope.signatureBase64.length>512||!Buffer.isBuffer(tlsLeafCertificateDER))throw Error('CACHE_TLS_LEAF_ENVELOPE_INVALID');
 const certChain=envelope.signerCertificateChainDERBase64.map(v=>Buffer.from(v,'base64')),payload=Buffer.from(envelope.payloadBase64,'base64'),signature=Buffer.from(envelope.signatureBase64,'base64'),expected=parseTLSLeafCertificateChain(tlsLeafCertificateDER),leaf=new X509Certificate(certChain[0]);
 if(certChain.some((v,i)=>v.toString('base64')!==envelope.signerCertificateChainDERBase64[i])||certChain.length!==expected.length||certChain.some((v,i)=>sha(v)!==sha(expected[i]))||payload.length>16384||payload.toString('base64')!==envelope.payloadBase64||signature.toString('base64')!==envelope.signatureBase64||!leaf.checkHost('golf-dev.soulanova.com')||leaf.ca||Date.parse(leaf.validFrom)>now||Date.parse(leaf.validTo)<=now||leaf.publicKey.asymmetricKeyType!=='ec'||leaf.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||sha(leaf.raw)!==expectedProfileCertificateSHA256||!verify('sha256',payload,leaf.publicKey,signature))throw Error('CACHE_TLS_LEAF_SIGNATURE_INVALID');
 const value=JSON.parse(payload.toString('utf8')),allowed=[...ACQUISITION_KEYS,'signerCertificateSHA256'].sort();
 if(JSON.stringify(Object.keys(value).sort())!==JSON.stringify(allowed)||value.schemaVersion!==DEVICE_CACHE_ACQUISITION_TLS_LEAF_V2||value.signerCertificateSHA256!==sha(leaf.raw)||!Number.isSafeInteger(value.fetchedAt)||!Number.isSafeInteger(value.expiresAt)||value.fetchedAt>now||value.expiresAt<=now||!Number.isSafeInteger(value.providerUpdateSequence)||value.providerUpdateSequence<0||!/^[a-f0-9]{64}$/.test(value.rawBodySHA256??'')||!/^[a-f0-9]{64}$/.test(value.normalizedSHA256??'')||!/^[a-f0-9]{64}$/.test(value.permissionSHA256??''))throw Error('CACHE_TLS_LEAF_CLAIMS_INVALID');
 return Object.freeze(value);
}
export function verifyDeviceCacheAcquisition(signed,pinnedCA){return verifySignedMetadata(signed,pinnedCA,16384);}

/** Verify that the independently signed V1 read-access proof and the
 * post-fetch acquisition receipt refer to the same trusted provider revision.
 * This is intentionally metadata-only and performs no network or disk IO. */
export function verifyDeviceCacheAcquisitionAccessSequence({signedAcquisition,signedAccess,pinnedCA}){
 const acquisition=verifyDeviceCacheAcquisition(signedAcquisition,pinnedCA),access=verifyDeviceCacheAccess(signedAccess,pinnedCA);
 if(acquisition.schemaVersion!=='soulgolf.device-course-cache-acquisition.v1'||access.schemaVersion!=='soulgolf.course-cache-access.v1'||
    acquisition.publicId!==access.publicId||acquisition.memberScope!==access.memberScope||acquisition.installationScope!==access.installationScope||
    !Number.isSafeInteger(acquisition.providerUpdateSequence)||acquisition.providerUpdateSequence<0||
    acquisition.providerUpdateSequence!==access.providerUpdateSequence)throw Error('CACHE_PROVIDER_UPDATE_SEQUENCE_MISMATCH');
 return Object.freeze({publicId:acquisition.publicId,memberScope:acquisition.memberScope,installationScope:acquisition.installationScope,
   providerUpdateSequence:acquisition.providerUpdateSequence,normalizedSHA256:acquisition.normalizedSHA256,
   fetchedAt:acquisition.fetchedAt,expiresAt:acquisition.expiresAt,accessValidUntil:access.validUntil});
}
