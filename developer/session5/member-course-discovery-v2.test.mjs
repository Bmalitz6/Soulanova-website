import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {X509Certificate} from 'node:crypto';
import {signedMetadata} from './development-enrollment-v2.mjs';
import {createMemberCourseDiscoveryV2Handler,validateMemberCourseDiscoveryQuery,verifyMemberCourseDiscoveryReceiptV2,
 MEMBER_COURSE_DISCOVERY_V2_ROUTE,STRACKA_SEARCH_COURSE_GROUPS} from './member-course-discovery-v2.mjs';

const member='123e4567-e89b-42d3-a456-426614174000', now=1_800_000_000_000;
async function fixture(t) {
 const dir=await mkdtemp(join(tmpdir(),'member-course-discovery-v2-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const keyPath=join(dir,'ca.key'),certPath=join(dir,'ca.crt');
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',keyPath],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',keyPath,'-out',certPath,'-days','1','-sha256','-subj','/CN=SYNTHETIC-COURSE-DISCOVERY-CA'],{stdio:'ignore'});
 return {dir,key:await readFile(keyPath),ca:new X509Certificate(await readFile(certPath)).raw};
}
function query(){return {name:'Monroe Country Club',city:'Monroe',regionCode:'NY',countryCode:'US',postalCode:'10950'};}
function response(){return {headersSent:false,writableEnded:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body){this.body=String(body);this.writableEnded=true;}};}
function request(body,{auth='Bearer SYNTHETIC.jwt',url=MEMBER_COURSE_DISCOVERY_V2_ROUTE}={}){return {method:'POST',url,headers:{authorization:auth},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};}
function rawCourse(publicId,name='Monroe Country Club',city='Monroe'){return {publicId,name,city,state:'NY',countryCode:'US',postalCode:'10950',gpsCoordinate:{latitude:41.3,longitude:-74.2},scorecard:{licensed:'must-not-escape'}};}
function makeHandler(f,{raw=[rawCourse('MONROE-SYNTHETIC')],overrides={}}={}){
 const calls={search:0,member:0,entitlement:0,reserve:0,stages:[]};
 const handler=createMemberCourseDiscoveryV2Handler({verifyMember:async token=>{calls.member++;return token==='SYNTHETIC.jwt'?{id:member}:null;},
  resolveEntitlement:async id=>{calls.entitlement++;return {active:id===member,memberScope:id,revision:4,accessUntil:now+300_000};},
  reserveSearch:async()=>{calls.reserve++;return true;},
  searchCourseGroups:async body=>{calls.search++;assert.equal(body.rows,25);assert.equal(body.offset,0);assert.equal(body.countryCode,'US');assert.equal(body.regionCode,'NY');assert.equal(body.includeUSGACourseIds,false);assert.equal(body.keywords,'Monroe Country Club');return {endpoint:STRACKA_SEARCH_COURSE_GROUPS,requests:1,credits:0,raw};},
  signReceipt:async payload=>signedMetadata(payload,f.key),pinnedCA:f.ca,now:()=>now,onStage:v=>calls.stages.push(v),...overrides});
 return {handler,calls};
}

test('exact authenticated zero-credit search returns sanitized unique match and signed member-bound receipt',async t=>{
 const f=await fixture(t),s=makeHandler(f),res=response();await s.handler(request(query()),res);
 assert.equal(res.status,200);const result=JSON.parse(res.body);assert.equal(result.providerCredits,0);assert.equal(result.providerRequests,1);assert.equal(result.suggestedPublicId,'MONROE-SYNTHETIC');
 assert.equal(result.candidates.length,1);assert.deepEqual(Object.keys(result.candidates[0]).sort(),['city','countryCode','name','postalCode','publicId','regionCode'].sort());
 assert.equal(JSON.stringify(result).includes('licensed'),false);assert.equal(s.calls.search,1);
 const verified=verifyMemberCourseDiscoveryReceiptV2(result.discoveryReceipt,{pinnedCA:f.ca,memberId:member,publicId:'MONROE-SYNTHETIC',now});
 assert.equal(verified.selectedPublicId,'MONROE-SYNTHETIC');assert.equal(verified.querySHA256.length,64);
});

test('ambiguous matches remain explicit candidates and do not auto-select a PublicId',async t=>{
 const f=await fixture(t),s=makeHandler(f,{raw:[rawCourse('MONROE-A'),rawCourse('MONROE-B')]});const res=response();await s.handler(request(query()),res);
 const result=JSON.parse(res.body);assert.equal(res.status,200);assert.equal(result.suggestedPublicId,null);assert.equal(result.candidates.length,2);
 assert.equal(verifyMemberCourseDiscoveryReceiptV2(result.discoveryReceipt,{pinnedCA:f.ca,memberId:member,publicId:'MONROE-B',now}).selectedPublicId,'MONROE-B');
});

test('no weak name-only, wrong-city or wrong-region match is promoted',async t=>{
 for(const candidate of [rawCourse('WRONG-CITY','Monroe Country Club','Nearby'),{...rawCourse('WRONG-REGION'),state:'NJ'}]){
  const f=await fixture(t),s=makeHandler(f,{raw:[candidate]}),res=response();await s.handler(request(query()),res);assert.equal(JSON.parse(res.body).suggestedPublicId,null);
 }
});

test('query validation rejects client-supplied provider identity and malformed coordinates',()=>{
 assert.throws(()=>validateMemberCourseDiscoveryQuery({...query(),publicId:'FORGED'}),/DISCOVERY_QUERY_INVALID/);
 assert.throws(()=>validateMemberCourseDiscoveryQuery({...query(),gpsCoordinate:{latitude:91,longitude:0}}),/DISCOVERY_COORDINATE_INVALID/);
});

test('invalid auth or entitlement performs no provider search',async t=>{
 const f=await fixture(t),s=makeHandler(f);let res=response();await s.handler(request(query(),{auth:'bad'}),res);assert.equal(res.status,401);assert.equal(s.calls.search,0);
 const denied=makeHandler(f,{overrides:{resolveEntitlement:async()=>null}});res=response();await denied.handler(request(query()),res);assert.equal(res.status,403);assert.equal(denied.calls.search,0);
});

test('atomic search limit, adapter endpoint/credit contract and signer verification fail closed',async t=>{
 const f=await fixture(t);let s=makeHandler(f,{overrides:{reserveSearch:async()=>false}});let res=response();await s.handler(request(query()),res);assert.equal(res.status,429);assert.equal(s.calls.search,0);
 s=makeHandler(f,{overrides:{searchCourseGroups:async()=>({endpoint:'/courses/getCourseGroupDetail',requests:1,credits:3,raw:rawCourse('FORGED')})}});res=response();await s.handler(request(query()),res);assert.equal(res.status,503);assert.equal(JSON.parse(res.body).providerRequests,1);assert.equal(s.calls.stages.at(-1).stage,'provider_search_failed');
 s=makeHandler(f,{overrides:{signReceipt:async p=>signedMetadata({...p,memberId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},f.key)}});res=response();await s.handler(request(query()),res);assert.equal(res.status,503);
});

test('tampered, expired and cross-member discovery receipts are rejected',async t=>{
 const f=await fixture(t),s=makeHandler(f),res=response();await s.handler(request(query()),res);const receipt=JSON.parse(res.body).discoveryReceipt;
 const changed=structuredClone(receipt);changed.payloadBase64=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(changed.payloadBase64,'base64').toString()),memberId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})).toString('base64');
 assert.throws(()=>verifyMemberCourseDiscoveryReceiptV2(changed,{pinnedCA:f.ca,memberId:member,publicId:'MONROE-SYNTHETIC',now}),/SIGNED_METADATA_INVALID/);
 assert.throws(()=>verifyMemberCourseDiscoveryReceiptV2(receipt,{pinnedCA:f.ca,memberId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',publicId:'MONROE-SYNTHETIC',now}),/DISCOVERY_RECEIPT_INVALID/);
 assert.throws(()=>verifyMemberCourseDiscoveryReceiptV2(receipt,{pinnedCA:f.ca,memberId:member,publicId:'OTHER',now}),/DISCOVERY_PUBLIC_ID_UNBOUND/);
 assert.throws(()=>verifyMemberCourseDiscoveryReceiptV2(receipt,{pinnedCA:f.ca,memberId:member,publicId:'MONROE-SYNTHETIC',now:now+301_000}),/SIGNED_METADATA_INVALID|DISCOVERY_RECEIPT_INVALID/);
});

test('correlates the first Development failure without emitting request or receipt data',async t=>{
 const f=await fixture(t),attemptId='1e9837b9-2a63-4b94-a429-90c211c64a90';
 const cases=[
  [{},'invalid','authentication',401,'AUTH_REQUIRED',0],
  [{reserveSearch:async()=>false},undefined,'rate_limit',429,'DISCOVERY_RATE_LIMITED',0],
  [{signReceipt:async()=>{throw Error('private signer details');}},undefined,'signed_receipt',503,'COURSE_DISCOVERY_UNAVAILABLE',1],
  [{},undefined,'response',200,'DISCOVERY_RESPONSE_SENT',1],
 ];
 for(const [overrides,auth,stage,httpStatus,code,search] of cases){
  const events=[],req=request(query(),{auth}),res=response();
  req.headers['x-soulgolf-discovery-attempt']=attemptId;
  const {handler,calls}=makeHandler(f,{overrides:{...overrides,onDiagnostic:event=>events.push(event)}});
  await handler(req,res);
  assert.deepEqual(events,[{attemptId,stage,httpStatus,code}]);
  assert.equal(res.status,httpStatus);
  if(httpStatus===429)assert.equal(res.headers['Retry-After'],String(Math.ceil((60_000-now%60_000)/1000)));
  assert.equal(calls.search,search);
 }
 const req=request(query()),res=response(),events=[];
 req.headers['x-soulgolf-discovery-attempt']='Private course name';
 await makeHandler(f,{overrides:{onDiagnostic:event=>events.push(event)}}).handler(req,res);
 assert.equal(res.status,200);
 assert.deepEqual(events,[]);
});
