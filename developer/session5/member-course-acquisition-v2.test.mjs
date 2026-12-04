import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {X509Certificate} from 'node:crypto';
import {createMemberCourseAcquisitionV2Handler,MEMBER_COURSE_ACQUISITION_V2_ROUTE,MEMBER_COURSE_ACQUISITION_V2_POLICY,
 signedTLSLeafMetadata,verifyTLSLeafMetadata,issueMemberCourseDeliveryReceiptV2,MEMBER_COURSE_DELIVERY_RECEIPT_V2} from './member-course-acquisition-v2.mjs';
import {signedMetadata,verifySignedMetadata} from './development-enrollment-v2.mjs';
import {createDevelopmentMemberEntitlementResolver} from '../soulgolf-delivery/device-enrollment-v3-runtime.mjs';

const member='123e4567-e89b-42d3-a456-426614174000', requestId='123e4567-e89b-42d3-a456-426614174001', now=1_800_000_000_000;
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'member-course-v2-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const key=join(dir,'ca.key'),cert=join(dir,'ca.crt');
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',key],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',key,'-out',cert,'-days','1','-sha256','-subj','/CN=SYNTHETIC-MEMBER-COURSE-CA'],{stdio:'ignore'});
 const signingKey=await readFile(key),caDER=new X509Certificate(await readFile(cert)).raw;
 const policy={schemaVersion:MEMBER_COURSE_ACQUISITION_V2_POLICY,environment:'development',projectRef:'rhkaerduobytsmezllpe',policyId:'SYNTHETIC-POLICY',publicId:'2XS4FGGP',endpoint:'/courses/getCourseGroupDetail',sourceClass:'STRACKA_INTERNAL',sourcePermissionSHA256:'a'.repeat(64),licenseEvidenceRef:'SYNTHETIC-LICENSE',nativeReviewSHA256:'b'.repeat(64),associationSourceSHA256:'c'.repeat(64),nativeIntegrationCommit:'d'.repeat(40),membershipRule:'synthetic-rule',priceCredits:3,maximumCredits:3,maximumRequests:1,standingOwnerApprovalRef:'SYNTHETIC-STANDING-APPROVAL',sourcePermissionExpiresAt:now+600000,sourceRetentionExpiresAt:now+365*24*60*60_000,issuedAt:now-1000,expiresAt:now+600000,noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:true};
 const source={schemaVersion:'synthetic.source-permission',publicId:policy.publicId,endpoint:policy.endpoint,sourceClass:policy.sourceClass,sourcePermissionSHA256:policy.sourcePermissionSHA256,expiresAt:now+600000,retentionExpiresAt:policy.sourceRetentionExpiresAt,serverPersistence:false,devicePersistence:true,watchTransfer:false,noAITransfer:true};
 return{dir,caDER,signingKey,policy,source,now};
}
function response(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body=''){this.body=Buffer.isBuffer(body)?Buffer.from(body):String(body);this.writableEnded=true;}};}
function request(body,{url=MEMBER_COURSE_ACQUISITION_V2_ROUTE,auth='Bearer SYNTHETIC.jwt.token'}={}){return{method:'POST',url,headers:{authorization:auth},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};}
function makeHandler(f,overrides={}){
 const policyEnvelope=signedMetadata(f.policy,f.signingKey),sourceEnvelope=signedMetadata(f.source,f.signingKey);let dispatches=0,stages=[];
 const handler=createMemberCourseAcquisitionV2Handler({verifyMember:async token=>token==='SYNTHETIC.jwt.token'?{id:member}:null,
  resolveEntitlement:async id=>({memberScope:id,active:true,revision:7,accessUntil:f.now+500000}),
  resolveSignedPolicy:async()=>policyEnvelope,resolveSourcePermission:async()=>sourceEnvelope,
  pinnedPolicyCA:f.caDER,verifySourcePermission:async envelope=>{const v=verifySignedMetadata(envelope,f.caDER);return{valid:true,publicId:v.publicId,endpoint:v.endpoint,sourcePermissionSHA256:v.sourcePermissionSHA256,sourceClass:v.sourceClass,serverPersistence:v.serverPersistence,devicePersistence:v.devicePersistence,watchTransfer:v.watchTransfer,noAITransfer:v.noAITransfer,expiresAt:v.expiresAt,retentionExpiresAt:v.retentionExpiresAt};},
  prepareRequestPermission:async input=>signedMetadata({schemaVersion:'synthetic.request-permission',policyId:input.policy.policyId,policySHA256:input.policySHA256,
   sourcePermissionSHA256:input.policy.sourcePermissionSHA256,publicId:input.policy.publicId,endpoint:input.policy.endpoint,memberId:input.memberId,
   entitlementRevision:input.entitlementRevision,requestId:input.requestId,issuedAt:input.issuedAt,expiresAt:input.expiresAt,
   priceCredits:input.policy.priceCredits,maximumRequests:1,maximumCredits:input.policy.maximumCredits,standingOwnerApprovalRef:input.policy.standingOwnerApprovalRef,
   noRetry:true,watchTransfer:false,serverPersistence:false,devicePersistence:input.policy.devicePersistence},f.signingKey),
  verifyRequestPermission:async(envelope,{expected})=>{const v=verifySignedMetadata(envelope,f.caDER);for(const [k,val] of Object.entries(expected))assert.equal(v[k],val);return v;},
  verifyDeliveryMetadata:async({signedEnvelope,signedRequestPermission,expected})=>({valid:true,...expected}),
  dispatchAuthorizedCourse:async input=>{dispatches++;assert.equal(input.publicId,'2XS4FGGP');assert.equal(input.endpoint,'/courses/getCourseGroupDetail');return{status:200,body:Buffer.from('{"course":"SYNTHETIC"}'),signedEnvelope:{schemaVersion:'synthetic.delivery'},signedRequestPermission:{schemaVersion:'synthetic.permission'},fetchedAt:f.now,displayUntil:f.now+300000,courseExpiresAt:f.policy.sourceRetentionExpiresAt};},
  ledgerDirectory:join(f.dir,'ledger'),now:()=>f.now,onStage:v=>stages.push(v),...overrides});
 return{handler,get dispatches(){return dispatches;},stages,sourceEnvelope};
}

test('JWT member entitlement and signed source policy permit one transient course response without device profile',async t=>{
 const f=await fixture(t),s=makeHandler(f),res=response();await s.handler(request({publicId:'2XS4FGGP',requestId}),res);
 assert.equal(res.status,200);assert.equal(s.dispatches,1);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
 assert.equal(res.headers['X-SoulGolf-Device-Persistence'],'enabled');assert.equal(Buffer.from(res.headers['X-SoulGolf-Complete-Course-Envelope'],'base64').toString(),'{"schemaVersion":"synthetic.delivery"}');
 assert.deepEqual(JSON.parse(Buffer.from(res.headers['X-SoulGolf-Device-Cache-Permission'],'base64').toString()),s.sourceEnvelope);assert.equal(Number(res.headers['X-SoulGolf-Course-Expires-At']),f.policy.sourceRetentionExpiresAt);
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

test('TLS-leaf signed receipt matches the verified peer leaf and carries fixed licensed retention expiry',async t=>{
 const f=await fixture(t);const envelope=issueMemberCourseDeliveryReceiptV2({policy:f.policy,policySHA256:'e'.repeat(64),memberId:member,
  entitlementRevision:7,requestId,fetchedAt:f.now,displayUntil:f.now+300000,signingKey:f.signingKey,signerCertificateChainDER:[f.caDER]});
 assert.equal(envelope.algorithm,'ECDSA-SHA256-TLS-LEAF-V1');
 const value=verifyTLSLeafMetadata(envelope,{peerLeafDER:f.caDER,now:f.now+1});
 assert.equal(value.schemaVersion,MEMBER_COURSE_DELIVERY_RECEIPT_V2);assert.equal(value.publicId,'2XS4FGGP');
 assert.equal(value.courseExpiresAt,f.policy.sourceRetentionExpiresAt);assert.equal(value.devicePersistence,true);
 assert.throws(()=>verifyTLSLeafMetadata(envelope,{peerLeafDER:Buffer.from('wrong-peer-leaf'),now:f.now+1}),/TLS_LEAF_METADATA_PEER_MISMATCH/);
});

test('central entitlement resolver uses authenticated Development membership projection without a device enrollment row',async()=>{
 const nowValue=now,encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const serviceJWT=`${encode({alg:'HS256',typ:'JWT'})}.${encode({iss:'supabase',ref:'rhkaerduobytsmezllpe',role:'service_role',exp:Math.floor((nowValue+600000)/1000)})}.synthetic-signature`;
 const calls=[];const resolver=createDevelopmentMemberEntitlementResolver({apiKey:'sb_secret_synthetic_secret_value',serviceRoleJWT:serviceJWT,now:()=>nowValue,
  fetcher:async(url,init)=>{calls.push({url:String(url),headers:new Headers(init.headers),method:init.method});const parsed=new URL(String(url));
   const value=parsed.pathname.endsWith('soulgolf_member_entitlement_revisions')?[{revision:9}]:parsed.pathname.endsWith('/rpc/soulgolf_watch_member_has_access')?true:
    [{provider:'soulanova_vip',entitlement_key:'soulanova_all_access',plan_key:'soulanova_vip',provider_product_id:'vip_six_months',underlying_store:null,status:'active',access_until:new Date(nowValue+3600000).toISOString()}];
   return{ok:true,json:async()=>value};}});
 const value=await resolver(member);assert.deepEqual(value,{memberScope:member,active:true,revision:9,accessUntil:nowValue+3600000});
 assert.equal(calls.length,3);assert.ok(calls.every(c=>c.url.startsWith('https://rhkaerduobytsmezllpe.supabase.co/rest/v1/')));
 assert.ok(calls.every(c=>c.headers.get('apikey')==='sb_secret_synthetic_secret_value'&&c.headers.get('authorization')===`Bearer ${serviceJWT}`));
});
