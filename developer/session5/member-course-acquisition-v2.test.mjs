import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,X509Certificate} from 'node:crypto';
import {createMemberCourseAcquisitionV2Handler,MEMBER_COURSE_ACQUISITION_V2_ROUTE,MEMBER_COURSE_ACQUISITION_V2_POLICY} from './member-course-acquisition-v2.mjs';
import {MEMBER_COURSE_DISCOVERY_V2_SCHEMA} from './member-course-discovery-v2.mjs';
import {signedMetadata,verifySignedMetadata} from './development-enrollment-v2.mjs';

const member='123e4567-e89b-42d3-a456-426614174000', requestId='123e4567-e89b-42d3-a456-426614174001', now=1_800_000_000_000;
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'member-course-v2-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const key=join(dir,'ca.key'),cert=join(dir,'ca.crt');
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',key],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',key,'-out',cert,'-days','1','-sha256','-subj','/CN=SYNTHETIC-MEMBER-COURSE-CA'],{stdio:'ignore'});
 const signingKey=await readFile(key),caDER=new X509Certificate(await readFile(cert)).raw;
 const policy={schemaVersion:MEMBER_COURSE_ACQUISITION_V2_POLICY,environment:'development',projectRef:'rhkaerduobytsmezllpe',policyId:'SYNTHETIC-POLICY',publicId:'2XS4FGGP',endpoint:'/courses/getCourseGroupDetail',sourceClass:'STRACKA_INTERNAL',sourcePermissionSHA256:'a'.repeat(64),licenseEvidenceRef:'SYNTHETIC-LICENSE',nativeReviewSHA256:'b'.repeat(64),associationSourceSHA256:'c'.repeat(64),nativeIntegrationCommit:'d'.repeat(40),membershipRule:'synthetic-rule',priceCredits:3,maximumCredits:3,maximumRequests:1,standingOwnerApprovalRef:'SYNTHETIC-STANDING-APPROVAL',sourcePermissionExpiresAt:now+600000,issuedAt:now-1000,expiresAt:now+600000,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:false};
 const source={schemaVersion:'synthetic.source-permission',publicId:policy.publicId,endpoint:policy.endpoint,sourceClass:policy.sourceClass,sourcePermissionSHA256:policy.sourcePermissionSHA256,expiresAt:now+600000,serverPersistence:false,devicePersistence:false,watchTransfer:false,noAITransfer:true};
 return{dir,caDER,signingKey,policy,source,now};
}
function response(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body=''){this.body=Buffer.isBuffer(body)?Buffer.from(body):String(body);this.writableEnded=true;}};}
function request(body,{url=MEMBER_COURSE_ACQUISITION_V2_ROUTE,auth='Bearer SYNTHETIC.jwt.token'}={}){return{method:'POST',url,headers:{authorization:auth},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};}
function makeHandler(f,overrides={}){
 const {testPolicy=f.policy,testSource=f.source,...deps}=overrides;
 const policyEnvelope=signedMetadata(testPolicy,f.signingKey),sourceEnvelope=signedMetadata(testSource,f.signingKey);let dispatches=0,stages=[];
 const handler=createMemberCourseAcquisitionV2Handler({verifyMember:async token=>token==='SYNTHETIC.jwt.token'?{id:member}:null,
  resolveEntitlement:async id=>({memberScope:id,active:true,revision:7,accessUntil:f.now+500000}),
  resolveSignedPolicy:async()=>policyEnvelope,resolveSourcePermission:async()=>sourceEnvelope,
  verifySourcePermission:async envelope=>{const v=verifySignedMetadata(envelope,f.caDER);return{valid:true,publicId:v.publicId,endpoint:v.endpoint,sourcePermissionSHA256:v.sourcePermissionSHA256,sourceClass:v.sourceClass,serverPersistence:v.serverPersistence,devicePersistence:v.devicePersistence,watchTransfer:v.watchTransfer,noAITransfer:v.noAITransfer,expiresAt:v.expiresAt};},
  prepareRequestPermission:async input=>signedMetadata({schemaVersion:'synthetic.request-permission',...input,publicId:testPolicy.publicId,policyId:testPolicy.policyId,memberId:input.memberId,requestId:input.requestId,maximumRequests:1,maximumCredits:3,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:false},f.signingKey),
  verifyRequestPermission:async(envelope,{expected})=>{const v=verifySignedMetadata(envelope,f.caDER);for(const [k,val] of Object.entries(expected))assert.equal(v[k],val);return v;},
  verifyDeliveryMetadata:async({signedEnvelope,signedRequestPermission,expected})=>({valid:true,...expected}),
  dispatchAuthorizedCourse:async input=>{dispatches++;assert.equal(input.publicId,testPolicy.publicId);assert.equal(input.endpoint,'/courses/getCourseGroupDetail');return{status:200,body:Buffer.from('{"course":"SYNTHETIC"}'),signedEnvelope:'SYNTHETIC-DELIVERY-ENVELOPE',signedRequestPermission:'SYNTHETIC-REQUEST-PERMISSION',fetchedAt:f.now,displayUntil:f.now+300000};},
  pinnedPolicyCA:f.caDER,ledgerDirectory:join(f.dir,'ledger'),now:()=>f.now,onStage:v=>stages.push(v),...deps});
 return{handler,get dispatches(){return dispatches;},stages};
}

test('JWT member entitlement and signed source policy permit one transient course response without device profile',async t=>{
 const f=await fixture(t),s=makeHandler(f),res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);
 assert.equal(res.status,200,JSON.stringify({body:String(res.body),stages:s.stages}));assert.equal(s.dispatches,1);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
 assert.equal(res.headers['X-SoulGolf-Device-Persistence'],'disabled');assert.equal(Buffer.from(res.headers['X-SoulGolf-Complete-Course-Envelope'],'base64').toString(),'"SYNTHETIC-DELIVERY-ENVELOPE"');
 const duplicate=response();await s.handler(request({publicId:'2XS4FGGP',requestId:'123e4567-e89b-42d3-a456-426614174002'}),duplicate);
 assert.equal(duplicate.status,409);assert.equal(s.dispatches,1);assert.equal(s.stages.at(-1).providerRequests,0);
 const files=await readdir(join(f.dir,'ledger'));assert.equal(files.length,1);assert.doesNotMatch(await readFile(join(f.dir,'ledger',files[0]),'utf8'),/SYNTHETIC\.jwt|SYNTHETIC-MEMBER/);
});

test('invalid authentication, inactive membership and absent signed policy stop before provider dispatch',async t=>{
 const f=await fixture(t);let s=makeHandler(f,{verifyMember:async()=>null}),res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);assert.equal(res.status,401);assert.equal(s.dispatches,0);
 s=makeHandler(f,{resolveEntitlement:async()=>null});res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);assert.equal(res.status,403);assert.equal(s.dispatches,0);
 s=makeHandler(f,{resolveSignedPolicy:async()=>null});res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);assert.equal(res.status,423);assert.equal(s.dispatches,0);
});

test('course policy, source permission and request policy failures are fail-closed',async t=>{
 const f=await fixture(t);let s=makeHandler(f,{resolveSourcePermission:async()=>null});let res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);assert.equal(res.status,423);assert.equal(s.dispatches,0);
 s=makeHandler(f,{resolveEntitlement:async id=>({memberScope:id,active:true,revision:7,accessUntil:f.now-1})});res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);assert.equal(res.status,403);assert.equal(s.dispatches,0);
 s=makeHandler(f,{verifyRequestPermission:async()=>{throw Error('invalid');}});res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);assert.equal(res.status,503);assert.equal(s.dispatches,0);
});

test('request schema cannot override member, course, price or arbitrary metadata',async t=>{
 const f=await fixture(t),s=makeHandler(f);let res=response();await s.handler(request({publicId:'2XS4FGGP',requestId,memberId:member}),res);assert.equal(res.status,400);assert.equal(s.dispatches,0);
 res=response();await s.handler(request({publicId:'UNREVIEWED',requestId}),res);assert.equal(res.status,423);assert.equal(s.dispatches,0);
});

test('signed discovery receipt binds a newly discovered course through policy issuance and one detail dispatch',async t=>{
 const f=await fixture(t),publicId='MONROE-SYNTHETIC',policy={...f.policy,publicId,policyId:'MONROE-POLICY'},source={...f.source,publicId};
 const query={name:'Monroe Country Club',city:'Monroe',regionCode:'NY',countryCode:'US'};
 const receipt=signedMetadata({schemaVersion:MEMBER_COURSE_DISCOVERY_V2_SCHEMA,environment:'development',projectRef:'rhkaerduobytsmezllpe',memberId:member,
  query,querySHA256:createHash('sha256').update(JSON.stringify(query)).digest('hex'),providerResponseSHA256:'e'.repeat(64),
  candidates:[{publicId,name:'Monroe Country Club',city:'Monroe',regionCode:'NY',countryCode:'US'}],suggestedPublicId:publicId,
  issuedAt:f.now-1,expiresAt:f.now+120000},f.signingKey);
 let received;
 const s=makeHandler(f,{testPolicy:policy,testSource:source,resolveSignedPolicy:async(id,context)=>{assert.equal(id,publicId);received=context.discoveryReceipt;return signedMetadata(policy,f.signingKey);},
  verifySourcePermission:async envelope=>{const v=verifySignedMetadata(envelope,f.caDER);return{valid:true,publicId:v.publicId,endpoint:v.endpoint,sourcePermissionSHA256:v.sourcePermissionSHA256,sourceClass:v.sourceClass,serverPersistence:v.serverPersistence,devicePersistence:v.devicePersistence,watchTransfer:v.watchTransfer,noAITransfer:v.noAITransfer,expiresAt:v.expiresAt};}});
 const preverified=(await import('./member-course-discovery-v2.mjs')).verifyMemberCourseDiscoveryReceiptV2(receipt,{pinnedCA:f.caDER,memberId:member,publicId,now:f.now});assert.equal(preverified.selectedPublicId,publicId);
 const res=response();await s.handler(request({publicId,requestId,discoveryReceipt:receipt}),res);
 assert.equal(res.status,200,JSON.stringify({body:String(res.body),stages:s.stages}));assert.equal(s.dispatches,1);assert.equal(received.memberId,member);assert.equal(received.selectedPublicId,publicId);
});

test('same receipt-bound acquisition contract accepts unrelated provider IDs without course allowlists',async t=>{
 const f=await fixture(t);
 for(const [index,publicId] of ['UNRELATED-PROVIDER-A','UNRELATED-PROVIDER-B'].entries()){
  const policy={...f.policy,publicId,policyId:`SYNTHETIC-POLICY-${index}`},source={...f.source,publicId};
  const query={name:`Synthetic Course ${index}`,city:`City ${index}`,regionCode:'NY',countryCode:'US'};
  const receipt=signedMetadata({schemaVersion:MEMBER_COURSE_DISCOVERY_V2_SCHEMA,environment:'development',projectRef:'rhkaerduobytsmezllpe',memberId:member,
   query,querySHA256:createHash('sha256').update(JSON.stringify(query)).digest('hex'),providerResponseSHA256:String(index).repeat(64),
   candidates:[{publicId,name:query.name,city:query.city,regionCode:query.regionCode,countryCode:query.countryCode}],suggestedPublicId:publicId,
   issuedAt:f.now-1,expiresAt:f.now+120000},f.signingKey);
  let dispatches=0;const s=makeHandler(f,{testPolicy:policy,testSource:source,resolveSignedPolicy:async id=>id===publicId?signedMetadata(policy,f.signingKey):null,
   dispatchAuthorizedCourse:async input=>{dispatches++;return{status:200,body:Buffer.from(JSON.stringify({source:'SYNTHETIC',publicId:input.publicId})),signedEnvelope:'SYNTHETIC-DELIVERY-ENVELOPE',
    signedRequestPermission:'SYNTHETIC-REQUEST-PERMISSION',fetchedAt:f.now,displayUntil:f.now+300000};}});
  const res=response();await s.handler(request({publicId,requestId:`123e4567-e89b-42d3-a456-42661417400${index+2}`,discoveryReceipt:receipt}),res);
  assert.equal(res.status,200,`provider identity ${publicId}: ${String(res.body)}`);assert.equal(dispatches,1);
 }
});
