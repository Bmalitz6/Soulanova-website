import { Buffer } from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, X509Certificate } from 'node:crypto';
import { canonicalReviewJSON, signDevelopmentReview, verifyDevelopmentReview, REVIEW_SIGNER_KEY_ID } from './contract.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function identityFixture() {
  const dir=mkdtempSync(join(tmpdir(),'soulanova-review-contract-'));
  const kp=join(dir,'key.pem'),cp=join(dir,'cert.pem');
  execFileSync('openssl',['genpkey','-algorithm','EC','-pkeyopt','ec_paramgen_curve:P-256','-out',kp]);
  execFileSync('openssl',['req','-new','-x509','-key',kp,'-sha256','-days','1','-subj','/CN=Test Review Signer/',
    '-addext','basicConstraints=critical,CA:FALSE','-addext','keyUsage=critical,digitalSignature','-out',cp]);
  const cert=new X509Certificate(readFileSync(cp));
  return {dir,key:createPrivateKey(readFileSync(kp)),der:cert.raw,pin:sha(cert.raw)};
}

function payload() {
  return {
    schemaVersion:'soulgolf.detached-source-review.v1', purpose:'development-static-source-and-archive-review',
    reviewedAt:Date.now(), reviewStatus:'PASS_STATIC_REVIEW_WITH_LIMITS',
    sourceTree:{sourceCommit:'a'.repeat(40),gitTree:'b'.repeat(40)},
    archive:{archiveTreeSHA256:'1'.repeat(64),featureManifestSHA256:'2'.repeat(64),hermesSHA256:'3'.repeat(64),
      appBundleId:'com.soulanova.wellness',appBuild:84,watchBundleId:'com.soulanova.wellness.watchkitapp',watchBuild:84,teamIdentifier:'3TYC2X852W'},
    reviewedFiles:[{path:'mobile-app/ios/native.swift',sha256:'4'.repeat(64)}],
    limitations:['Static review only.'],
    nonAuthorizations:{acquisitionCapabilityIssued:false,providerSpendingAuthorized:false,providerRequestAuthorized:false,
      listenerStartAuthorized:false,watchTransferAuthorized:false,deploymentAuthorized:false,productionChangeAuthorized:false},
  };
}

test('canonical JSON uses recursively UTF-8-sorted keys and safe integer numbers',()=>{
  assert.deepEqual(canonicalReviewJSON({z:1,a:{b:true,a:'x'}}),canonicalReviewJSON({a:{a:'x',b:true},z:1}));
  assert.throws(()=>canonicalReviewJSON({amount:1.5}),/REVIEW_CANONICAL_NUMBER_INVALID/);
  assert.throws(()=>canonicalReviewJSON({amount:Number.MAX_SAFE_INTEGER+1}),/REVIEW_CANONICAL_NUMBER_INVALID/);
});

test('review-only ECDSA signature round-trips with an explicit trust pin',()=>{
  const id=identityFixture();
  try {
    const p=payload(); const signed=signDevelopmentReview(p,id.key,id.der,id.pin); const bytes=canonicalReviewJSON(p);
    const v=verifyDevelopmentReview(bytes,signed.envelope,{signerCertificateSHA256:id.pin,signerKeyId:REVIEW_SIGNER_KEY_ID});
    assert.equal(v.sourceTree.sourceCommit,p.sourceTree.sourceCommit);
    assert.equal(signed.envelope.payloadSHA256,sha(bytes));
    assert.deepEqual(Object.values(v.nonAuthorizations),Array(7).fill(false));
  } finally {rmSync(id.dir,{recursive:true,force:true});}
});

test('signature rejects altered bytes and signer pins',()=>{
  const id=identityFixture();
  try {
    const bytes=canonicalReviewJSON(payload()); const sig=signDevelopmentReview(JSON.parse(bytes),id.key,id.der,id.pin).envelope;
    const tampered=Buffer.from(bytes.toString().replace('PASS_STATIC_REVIEW_WITH_LIMITS','PASS_STATIC_REVIEW'));
    assert.throws(()=>verifyDevelopmentReview(tampered,sig,{signerCertificateSHA256:id.pin,signerKeyId:REVIEW_SIGNER_KEY_ID}));
    assert.throws(()=>verifyDevelopmentReview(bytes,sig,{signerCertificateSHA256:'5'.repeat(64),signerKeyId:REVIEW_SIGNER_KEY_ID}),/REVIEW_SIGNER_PIN_MISMATCH/);
  } finally {rmSync(id.dir,{recursive:true,force:true});}
});

test('signer rejects any provider, route, Watch, deployment, or Production authority',()=>{
  const id=identityFixture();
  try {
    const p=payload();p.nonAuthorizations.providerRequestAuthorized=true;
    assert.throws(()=>signDevelopmentReview(p,id.key,id.der,id.pin),/REVIEW_PAYLOAD_SCOPE_INVALID/);
  } finally {rmSync(id.dir,{recursive:true,force:true});}
});
