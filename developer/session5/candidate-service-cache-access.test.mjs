import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,X509Certificate} from 'node:crypto';
import {prepareCandidateServiceCacheAccess,CANDIDATE_SERVICE_CACHE_SCHEMA,DEVELOPMENT_PROJECT_REF} from './candidate-service-cache-access.mjs';
import {SESSION4_CACHE_BINDING_CAS,SESSION4_CACHE_BINDING_REGISTRATION} from './serve-complete-course.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
async function fixture(fn){
 const dir=await mkdtemp(join(tmpdir(),'candidate-cache-service-'));
 try{
  execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',join(dir,'issuer.key'),'-out',join(dir,'issuer.crt'),'-days','2','-subj','/CN=SYNTHETIC-CANDIDATE-ISSUER','-addext','basicConstraints=critical,CA:TRUE'],{stdio:'ignore'});
  execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',join(dir,'receipt.key'),'-out',join(dir,'receipt.crt'),'-days','2','-subj','/CN=SYNTHETIC-POSTFLIGHT-CA','-addext','basicConstraints=critical,CA:TRUE'],{stdio:'ignore'});
  const paths={issuerCert:join(dir,'issuer.crt'),issuerKey:join(dir,'issuer.key'),receiptCert:join(dir,'receipt.crt'),receipt:join(dir,'receipt.json')};
  const cert=await readFile(paths.issuerCert),receiptCa=await readFile(paths.receiptCert),key=await readFile(paths.issuerKey),receiptBytes=Buffer.from('{"fixture":"signed-v18-evidence"}');
  await (await import('node:fs/promises')).writeFile(paths.receipt,receiptBytes);
  const config={schemaVersion:CANDIDATE_SERVICE_CACHE_SCHEMA,environment:'development',projectRef:DEVELOPMENT_PROJECT_REF,
   ownerCacheImplementationApproved:true,serviceOrigin:'https://golf-dev.soulanova.com',
   issuerCertificateFile:paths.issuerCert,issuerPrivateKeyFile:paths.issuerKey,issuerCertificateSHA256:sha(new X509Certificate(cert).raw),
   receiptCACertificateFile:paths.receiptCert,postflightReceiptFile:paths.receipt,postflightReceiptSHA256:sha(receiptBytes),
   registrationContractSHA256:SESSION4_CACHE_BINDING_REGISTRATION.contractSHA256,
   replacementContractSHA256:SESSION4_CACHE_BINDING_CAS.contractSHA256,
   courses:[{publicId:'2XS4FGGP',dynamicInitialPermission:true},{publicId:'2FYFPX7Z',dynamicInitialPermission:true}]};
  const result=await fn({dir,paths,cert,receiptCa,key,receiptBytes,config});
  key.fill(0);return result;
 }finally{await rm(dir,{recursive:true,force:true});}
}

test('candidate cache handler prepares from service issuer and v18 receipt without member enrollment or course grant',async()=>fixture(async f=>{
 let enrollmentReads=0,receiptVerified=0,handlerCalls=0;
 const resolver=async()=>{enrollmentReads++;return null;};
 const prepared=await prepareCandidateServiceCacheAccess(f.config,{now:Date.now(),
  verifyHostedReceipt:async(value,{caDER,now})=>{receiptVerified++;assert.equal(new X509Certificate(caDER).ca,true);assert.ok(now>0);return{
   schemaVersion:'soulgolf.device-course-cache-binding-hosted-postflight.v3',environment:'development',projectRef:DEVELOPMENT_PROJECT_REF,
   edgeHandlerVersion:18,edgeHandlerStatus:'ACTIVE',jwtVerified:true,
   registrationContractSHA256:f.config.registrationContractSHA256,replacementContractSHA256:f.config.replacementContractSHA256,coursePayloadStored:false};},
  resolveActiveEnrollment:resolver,publicAnonKey:'SYNTHETIC-PUBLIC-KEY',createHandler:async(runtime,opts)=>{handlerCalls++;assert.equal(runtime.profile,null);assert.equal(opts.resolveActiveEnrollment,resolver);assert.equal(opts.publicAnonKey,'SYNTHETIC-PUBLIC-KEY');return async()=>{};},
  readPrivateFile:async path=>{const lookup={ [f.paths.issuerCert]:f.cert,[f.paths.issuerKey]:f.key,[f.paths.receiptCert]:f.receiptCa,[f.paths.receipt]:f.receiptBytes};assert.ok(lookup[path],`unexpected protected read ${path}`);return Buffer.from(lookup[path]);}
 });
 assert.equal(prepared.handlerPrepared,true);assert.equal(prepared.memberEnrollmentRead,false);assert.equal(prepared.coursePermissionRead,false);
 assert.equal(prepared.authorizationAttempted,false);assert.equal(prepared.providerRequests,0);assert.equal(prepared.paidRequestsAuthorized,0);
 assert.equal(handlerCalls,1);assert.equal(receiptVerified,1);assert.equal(enrollmentReads,0);
 assert.deepEqual([...prepared.runtime.slots.keys()].sort(),['2FYFPX7Z','2XS4FGGP']);
 assert.equal(prepared.runtime.hostedReceipt.edgeHandlerVersion,18);
}));

test('candidate cache service may be scoped to only Stony Ford',async()=>fixture(async f=>{
 f.config.courses=[{publicId:'2XS4FGGP',dynamicInitialPermission:true}];
 const prepared=await prepareCandidateServiceCacheAccess(f.config,{verifyHostedReceipt:async()=>({
  schemaVersion:'soulgolf.device-course-cache-binding-hosted-postflight.v3',environment:'development',projectRef:DEVELOPMENT_PROJECT_REF,
  edgeHandlerVersion:18,edgeHandlerStatus:'ACTIVE',jwtVerified:true,registrationContractSHA256:f.config.registrationContractSHA256,
  replacementContractSHA256:f.config.replacementContractSHA256,coursePayloadStored:false}),resolveActiveEnrollment:async()=>null,
  readPrivateFile:async path=>({[f.paths.issuerCert]:f.cert,[f.paths.issuerKey]:f.key,[f.paths.receiptCert]:f.receiptCa,[f.paths.receipt]:f.receiptBytes}[path]??Buffer.alloc(0)),
  createHandler:async()=>async()=>{}});
 assert.equal(prepared.handlerPrepared,true);assert.deepEqual([...prepared.runtime.slots.keys()],['2XS4FGGP']);
}));

test('candidate cache preparation rejects contract drift, bad receipt hash and unscoped course IDs',async()=>fixture(async f=>{
 const deps={verifyHostedReceipt:async()=>({schemaVersion:'soulgolf.device-course-cache-binding-hosted-postflight.v3',environment:'development',projectRef:DEVELOPMENT_PROJECT_REF,edgeHandlerVersion:18,edgeHandlerStatus:'ACTIVE',jwtVerified:true,registrationContractSHA256:f.config.registrationContractSHA256,replacementContractSHA256:f.config.replacementContractSHA256,coursePayloadStored:false}),resolveActiveEnrollment:async()=>null,
  readPrivateFile:async path=>({[f.paths.issuerCert]:f.cert,[f.paths.issuerKey]:f.key,[f.paths.receiptCert]:f.receiptCa,[f.paths.receipt]:f.receiptBytes}[path]??Buffer.from('')),
  createHandler:async()=>async()=>{}};
 for(const config of [
  {...f.config,postflightReceiptSHA256:'0'.repeat(64)},
  {...f.config,replacementContractSHA256:'0'.repeat(64)},
  {...f.config,courses:[{publicId:'UNAPPROVED',dynamicInitialPermission:true},{publicId:'2FYFPX7Z',dynamicInitialPermission:true}]},
 ])await assert.rejects(prepareCandidateServiceCacheAccess(config,deps));
}));

test('candidate cache preparation requires dynamic enrollment resolver and signed postflight verifier',async()=>fixture(async f=>{
 const base={readPrivateFile:async()=>Buffer.alloc(0)};
 await assert.rejects(prepareCandidateServiceCacheAccess(f.config,{...base,verifyHostedReceipt:async()=>({})}),/CONFIG_INVALID/);
 await assert.rejects(prepareCandidateServiceCacheAccess(f.config,{...base,resolveActiveEnrollment:async()=>null}),/CONFIG_INVALID/);
}));
