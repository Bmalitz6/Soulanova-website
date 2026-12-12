import { Buffer } from 'node:buffer';
import { createHash, createPublicKey, sign, verify, X509Certificate } from 'node:crypto';

export const REVIEW_SIGNATURE_SCHEMA = 'soulanova.development.native-review-signature.v1';
export const REVIEW_PAYLOAD_SCHEMA = 'soulgolf.detached-source-review.v1';
export const REVIEW_PURPOSE = 'development-static-source-and-archive-review';
export const REVIEW_SIGNER_KEY_ID = 'soulanova-development-native-review-v1';
export const REVIEW_SIGNER_CERT_SHA256 = 'd1e61dfcb9852dffea837f5841e1de8d6b9f7b246890d6518bcfa8343c46a884';
export const REVIEW_DOMAIN = `${REVIEW_SIGNATURE_SCHEMA}\n`;

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const SHA256 = /^[a-f0-9]{64}$/;
const GIT_OBJECT = /^[a-f0-9]{40}$/;
const AUTH_KEYS = Object.freeze(['acquisitionCapabilityIssued','providerSpendingAuthorized','providerRequestAuthorized',
  'listenerStartAuthorized','watchTransferAuthorized','deploymentAuthorized','productionChangeAuthorized']);
const PAYLOAD_KEYS = Object.freeze(['schemaVersion','purpose','reviewedAt','reviewStatus','sourceTree','archive',
  'reviewedFiles','limitations','nonAuthorizations']);
const ARCHIVE_KEYS = Object.freeze(['archiveTreeSHA256','featureManifestSHA256','hermesSHA256','appBundleId','appBuild',
  'watchBundleId','watchBuild','teamIdentifier']);
const utf8Compare = (a,b) => Buffer.compare(Buffer.from(a,'utf8'),Buffer.from(b,'utf8'));
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());

export function canonicalReviewJSON(value) {
  const encode = item => {
    if (item === null) return 'null';
    if (typeof item === 'string') return JSON.stringify(item);
    if (typeof item === 'boolean') return item ? 'true' : 'false';
    if (typeof item === 'number') {
      if (!Number.isSafeInteger(item) || Object.is(item,-0)) throw new Error('REVIEW_CANONICAL_NUMBER_INVALID');
      return String(item);
    }
    if (Array.isArray(item)) return `[${item.map(encode).join(',')}]`;
    if (item && typeof item === 'object' && Object.getPrototypeOf(item) === Object.prototype) {
      return `{${Object.keys(item).sort(utf8Compare).map(key=>`${JSON.stringify(key)}:${encode(item[key])}`).join(',')}}`;
    }
    throw new Error('REVIEW_CANONICAL_VALUE_INVALID');
  };
  return Buffer.from(encode(value),'utf8');
}

function validatePayload(payload) {
  if (!exact(payload,PAYLOAD_KEYS) || payload.schemaVersion!==REVIEW_PAYLOAD_SCHEMA || payload.purpose!==REVIEW_PURPOSE ||
      !Number.isSafeInteger(payload.reviewedAt) || payload.reviewedAt<0 ||
      !['PASS_STATIC_REVIEW','PASS_STATIC_REVIEW_WITH_LIMITS'].includes(payload.reviewStatus) ||
      !exact(payload.sourceTree,['sourceCommit','gitTree']) || !GIT_OBJECT.test(payload.sourceTree.sourceCommit??'') ||
      !GIT_OBJECT.test(payload.sourceTree.gitTree??'') || !exact(payload.archive,ARCHIVE_KEYS) ||
      !['archiveTreeSHA256','featureManifestSHA256','hermesSHA256'].every(k=>SHA256.test(payload.archive[k]??'')) ||
      typeof payload.archive.appBundleId!=='string' || !/^[-A-Za-z0-9.]{3,255}$/.test(payload.archive.appBundleId) ||
      typeof payload.archive.watchBundleId!=='string' || !/^[-A-Za-z0-9.]{3,255}$/.test(payload.archive.watchBundleId) ||
      typeof payload.archive.teamIdentifier!=='string' || !/^[A-Z0-9]{10}$/.test(payload.archive.teamIdentifier) ||
      !Number.isSafeInteger(payload.archive.appBuild) || payload.archive.appBuild<1 ||
      !Number.isSafeInteger(payload.archive.watchBuild) || payload.archive.watchBuild<1 ||
      !Array.isArray(payload.reviewedFiles) || payload.reviewedFiles.length<1 || payload.reviewedFiles.length>512 ||
      !Array.isArray(payload.limitations) || payload.limitations.length>64 ||
      payload.limitations.some(x=>typeof x!=='string'||x.length>2048) ||
      !exact(payload.nonAuthorizations,AUTH_KEYS) || AUTH_KEYS.some(k=>payload.nonAuthorizations[k]!==false)) {
    throw new Error('REVIEW_PAYLOAD_SCOPE_INVALID');
  }
  const seen=new Set();
  for (const f of payload.reviewedFiles) {
    if (!exact(f,['path','sha256']) || typeof f.path!=='string' || f.path.length>512 || f.path.startsWith('/') ||
        f.path.split('/').some(p=>!p||p==='.'||p==='..') || !SHA256.test(f.sha256??'') || seen.has(f.path)) {
      throw new Error('REVIEW_FILES_INVALID');
    }
    seen.add(f.path);
  }
}

function validateCertificate(der,pin,reviewedAt) {
  if (!Buffer.isBuffer(der) || hash(der)!==pin) throw new Error('REVIEW_SIGNER_PIN_MISMATCH');
  const cert=new X509Certificate(der); const details=cert.publicKey.asymmetricKeyDetails;
  if (cert.ca || cert.publicKey.asymmetricKeyType!=='ec' || details?.namedCurve!=='prime256v1') throw new Error('REVIEW_SIGNER_KEY_INVALID');
  const at=new Date(reviewedAt);
  if (!Number.isFinite(at.getTime()) || at<new Date(cert.validFrom) || at>new Date(cert.validTo)) throw new Error('REVIEW_SIGNER_CERTIFICATE_TIME_INVALID');
  return cert;
}

export function signDevelopmentReview(payload, privateKey, certificateDER, expectedPin = REVIEW_SIGNER_CERT_SHA256) {
  validatePayload(payload);
  const canonicalBytes=canonicalReviewJSON(payload);
  const cert=validateCertificate(certificateDER,expectedPin,payload.reviewedAt);
  if (!createPublicKey(privateKey).export({type:'spki',format:'der'}).equals(cert.publicKey.export({type:'spki',format:'der'}))) {
    throw new Error('REVIEW_SIGNER_KEY_MISMATCH');
  }
  const envelope={schemaVersion:REVIEW_SIGNATURE_SCHEMA,algorithm:'ECDSA-SHA256',signatureEncoding:'ASN.1-DER',
    signerKeyId:REVIEW_SIGNER_KEY_ID,signerCertificateSHA256:expectedPin,
    certificateDERBase64:certificateDER.toString('base64'),payloadSHA256:hash(canonicalBytes),
    signatureBase64:sign('sha256',Buffer.concat([Buffer.from(REVIEW_DOMAIN,'utf8'),canonicalBytes]),privateKey).toString('base64')};
  return {canonicalBytes,envelope};
}

export function verifyDevelopmentReview(payloadBytes,envelope,trust={ signerCertificateSHA256:REVIEW_SIGNER_CERT_SHA256, signerKeyId:REVIEW_SIGNER_KEY_ID }) {
  const keys=['schemaVersion','algorithm','signatureEncoding','signerKeyId','signerCertificateSHA256','certificateDERBase64','payloadSHA256','signatureBase64'];
  if (!Buffer.isBuffer(payloadBytes) || payloadBytes.length<1 || payloadBytes.length>512000 || !exact(envelope,keys) ||
      envelope.schemaVersion!==REVIEW_SIGNATURE_SCHEMA || envelope.algorithm!=='ECDSA-SHA256' ||
      envelope.signatureEncoding!=='ASN.1-DER' || envelope.signerKeyId!==trust.signerKeyId ||
      typeof envelope.signatureBase64!=='string' || typeof envelope.certificateDERBase64!=='string' ||
      !SHA256.test(envelope.payloadSHA256??'')) throw new Error('REVIEW_SIGNATURE_ENVELOPE_INVALID');
  const payload=JSON.parse(payloadBytes.toString('utf8')); validatePayload(payload);
  const canonicalBytes=canonicalReviewJSON(payload);
  if (!canonicalBytes.equals(payloadBytes) || hash(payloadBytes)!==envelope.payloadSHA256) throw new Error('REVIEW_PAYLOAD_CANONICAL_OR_HASH_INVALID');
  const der=Buffer.from(envelope.certificateDERBase64,'base64');
  if (!der.length || der.toString('base64')!==envelope.certificateDERBase64 || envelope.signerCertificateSHA256!==trust.signerCertificateSHA256) {
    throw new Error('REVIEW_SIGNER_PIN_MISMATCH');
  }
  const cert=validateCertificate(der,trust.signerCertificateSHA256,payload.reviewedAt);
  const sig=Buffer.from(envelope.signatureBase64,'base64');
  if (!sig.length || sig.toString('base64')!==envelope.signatureBase64 ||
      !verify('sha256',Buffer.concat([Buffer.from(REVIEW_DOMAIN,'utf8'),payloadBytes]),cert.publicKey,sig)) {
    throw new Error('REVIEW_SIGNATURE_INVALID');
  }
  return payload;
}
