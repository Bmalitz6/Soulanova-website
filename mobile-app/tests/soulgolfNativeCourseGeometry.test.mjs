import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {X509Certificate,createHash,sign} from 'node:crypto';import {Buffer} from 'node:buffer';import {gzipSync} from 'node:zlib';import ts from 'typescript';import {createRequire} from 'node:module';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('committed two-course signed policies interoperate with native validation and bounded actual-ID association (LOCAL FIXTURES ONLY)',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'session3-normal-native-'));try{
  const archive=execFileSync('git',['archive','9270911','developer/session5'],{cwd:path.resolve('../..','SoulGolf-Session5-STRACKA-GPS'),maxBuffer:20*1024*1024});execFileSync('tar',['-x','-C',dir],{input:archive});
  const {prepareCourseSelectionReview}=await import(pathToFileURL(path.join(dir,'developer/session5/course-selection-policy.mjs')));
  const {reviewedCourse}=await import(pathToFileURL(path.join(dir,'developer/session5/reviewed-course-registry.mjs')));
  execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,'LOCAL-TEST.key')],{stdio:'ignore'});execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',path.join(dir,'LOCAL-TEST.key'),'-out',path.join(dir,'LOCAL-TEST.crt'),'-days','1','-sha256','-subj','/CN=LOCAL-TEST-NOT-PHONE-IDENTITY'],{stdio:'ignore'});
  const caPrivateKey=fs.readFileSync(path.join(dir,'LOCAL-TEST.key')),caDER=new X509Certificate(fs.readFileSync(path.join(dir,'LOCAL-TEST.crt'))).raw,now=Date.now(),profile={schemaVersion:'soulgolf.gps.enrollment.v2',enrollmentId:'DEV-'+'a'.repeat(64),clientCertificateSHA256:'c'.repeat(64),memberScope:'LOCAL-TEST-MEMBER',installationScope:'LOCAL-TEST-INSTALL',enrollmentExpiresAt:now+86400000,caDERBase64:caDER.toString('base64')},stableProfilePayload=Buffer.from(JSON.stringify(profile)),ids=['2FYFPX7Z','2XS4FGGP'];
  const approval={ownerApproved:true,maximumCombinedCredits:6,maximumRequestsPerCourse:1,batchId:'LOCAL-FIXTURE-NOT-ACTUAL-APPROVAL',evidenceRef:'LOCAL-FIXTURE-NOT-OWNER-PERMISSION',reviewerEvidenceRef:'LOCAL-FIXTURE-REVIEWER',approvedAt:now,expiresAt:now+600000,licenseUntil:now+600000,hostUntil:now+600000,displayUntil:now+600000,pricing:Object.fromEntries(ids.map(id=>[id,{accountPriceCredits:3,priceSource:'owner-current-account-specific-confirmation',confirmedAt:now}]))};
  const algorithmSourceSHA256=sha(Buffer.concat(['otterkill-runtime-association-v1.mjs','reviewed-course-registry.mjs'].map(f=>fs.readFileSync(path.join(dir,'developer/session5',f)))));assert.equal(algorithmSourceSHA256,'48c5243c25bcf2634bed7307163150f8727b5baa40add99e1a4618adfacaa4f4');
  const packet=prepareCourseSelectionReview({profile,stableProfilePayload,caPrivateKey,approval,algorithmSourceSHA256,now});
  const inputs=packet.reviews.map(r=>{const c=reviewedCourse(r.policy.publicId),lat=(c.bounds.south+c.bounds.north)/2,lon=(c.bounds.west+c.bounds.east)/2,holes=Array.from({length:18},(_,i)=>({holeId:901+i,holeNumber:i+1})).reverse(),gps=holes.map(h=>({holeId:h.holeId,gpsType:'HoleBoundry',shapes:[[{latitude:lat,longitude:lon},{latitude:lat+.001,longitude:lon+.001}]]}));return{policy:r.policy,body:JSON.stringify({publicId:c.publicId,layouts:[{holes},{holes:[{holeId:0,holeNumber:0}]}],gpsItems:null,data:gzipSync(Buffer.from(JSON.stringify(gps))).toString('base64')}),envelope:{schemaVersion:'soulgolf.gps-course-delivery.v2',sourceClass:'STRACKA_INTERNAL',publicId:c.publicId,endpoint:'/courses/getCourseGroupGPS',coursePolicySHA256:sha(Buffer.from(r.signedPolicy.payloadBase64,'base64')),binding:r.policy.binding,initialHoleNumber:1,fetchedAt:now,displayUntil:r.policy.displayUntil,contractCommit:'19ffb90f05d983eac16194dc87e494bcfdfe38ce',parserCommit:'cbe43755dbffd68a60da860b4db34f17d78e4e88',serverPersistence:false,devicePersistence:false},gps};});
  const unapproved=structuredClone(packet),signed=value=>{const payload=Buffer.from(JSON.stringify(value));return{algorithm:'ECDSA-SHA256',payloadBase64:payload.toString('base64'),signatureBase64:sign('sha256',payload,caPrivateKey).toString('base64')};};
  for(const review of unapproved.reviews){review.policy.ownerSpendingApproval.approved=false;review.signedPolicy=signed(review.policy);review.capability.coursePolicySHA256=sha(Buffer.from(review.signedPolicy.payloadBase64,'base64'));review.signedCapability=signed(review.capability);}
  const fixture={packet,unapproved,base:{...profile,protectedProfileSHA256:sha(stableProfilePayload)},inputs,now};fs.writeFileSync(path.join(dir,'fixture.json'),JSON.stringify(fixture));
  fs.writeFileSync(path.join(dir,'main.swift'),`import Foundation
import Security
let input=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[1]))) as! [String:Any]
let packet=input["packet"] as! [String:Any],base=input["base"] as! [String:Any],now=input["now"] as! Double
let ca=SecCertificateCreateWithData(nil,Data(base64Encoded:base["caDERBase64"] as! String)! as CFData)!
let policies=try SoulGolfMemberCourses.verifyCoursePolicies(packet,base:base,ca:ca,now:now)
precondition(policies.count==2)
var allResolved:[[String:Any]]=[]
for entry in input["inputs"] as! [[String:Any]] {
 let body=(entry["body"] as! String).data(using:.utf8)!,p=entry["policy"] as! [String:Any],e=entry["envelope"] as! [String:Any]
 let resolved=try SoulGolfCourseGeometry.resolve(body:body,policy:p,envelope:e,now:now,statusUntil:now+30000)
 allResolved.append(resolved)
 let a=resolved["authority"] as! [String:Any],reviews=a["permittedHoles"] as! [[String:Any]]
 precondition(reviews.count==18);precondition((reviews[0]["selection"] as! [String:Any])["holeId"] as! Int==901)
 let decoded=try JSONSerialization.jsonObject(with:(resolved["body"] as! String).data(using:.utf8)!) as! [String:Any]
 precondition((resolved["quarantinedLayouts"] as! [[String:Any]]).count==1)
 precondition(decoded["data"]==nil&&SoulGolfGPSV2.same(decoded["gpsItems"],entry["gps"]))
 precondition(SoulGolfGPSV2.same((a["courseProof"] as! [String:Any])["originalEnvelope"],e))
 let originalLayouts=decoded["layouts"] as! [[String:Any]],firstHole=(originalLayouts[0]["holes"] as! [[String:Any]])[0]
 var conflict=decoded;conflict["layouts"]=[originalLayouts[0],["holes":[["holeId":firstHole["holeId"]!,"holeNumber":0]]]]
 rejects{_ = try SoulGolfCourseGeometry.resolve(body:JSONSerialization.data(withJSONObject:conflict),policy:p,envelope:e,now:now,statusUntil:now+30000)}
 var ambiguous=decoded;ambiguous["layouts"]=[originalLayouts[0],originalLayouts[0]]
 rejects{_ = try SoulGolfCourseGeometry.resolve(body:JSONSerialization.data(withJSONObject:ambiguous),policy:p,envelope:e,now:now,statusUntil:now+30000)}
}
try JSONSerialization.data(withJSONObject:allResolved).write(to:URL(fileURLWithPath:CommandLine.arguments[2]))
func rejects(_ action:() throws -> Void){do{try action();fatalError("accepted invalid input")}catch{}}
var foreign=base;foreign["memberScope"]="OTHER-LOCAL-MEMBER"
rejects{_ = try SoulGolfMemberCourses.verifyCoursePolicies(packet,base:foreign,ca:ca,now:now)}
rejects{_ = try SoulGolfMemberCourses.verifyCoursePolicies(packet,base:base,ca:ca,now:now+1800001)}
var tampered=packet,rows=packet["reviews"] as! [[String:Any]],p=rows[0]["policy"] as! [String:Any];p["maximumRequests"]=2;rows[0]["policy"]=p;tampered["reviews"]=rows
rejects{_ = try SoulGolfMemberCourses.verifyCoursePolicies(tampered,base:base,ca:ca,now:now)}
rejects{_ = try SoulGolfMemberCourses.verifyCoursePolicies(input["unapproved"] as! [String:Any],base:base,ca:ca,now:now)}
print("PASS LOCAL FIXTURES: two signed courses, eighteen actual-ID joins each, unchanged arrays, unapproved signed policy rejected")
`);
  const bin=path.join(dir,'verify');execFileSync('xcrun',['swiftc','native/SoulGolfGPSHTTPS.swift','native/SoulGolfCourseGeometry.swift','native/SoulGolfDeviceCourseCache.swift','native/SoulGolfMemberCourses.swift','native/SoulGolfCompleteCoursePolicy.swift',path.join(dir,'main.swift'),'-o',bin],{maxBuffer:1024*1024});assert.match(execFileSync(bin,[path.join(dir,'fixture.json'),path.join(dir,'resolved.json')],{encoding:'utf8'}),/PASS LOCAL FIXTURES/);
  const resolved=JSON.parse(fs.readFileSync(path.join(dir,'resolved.json'),'utf8')),require=createRequire(import.meta.url),cache=new Map(),base=path.resolve('soulgolf');
  function load(name){const file=path.resolve(base,name);if(cache.has(file))return cache.get(file);const m={exports:{}};cache.set(file,m.exports);new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(v=>v.startsWith('.')?load(path.relative(base,path.resolve(path.dirname(file),v+'.ts'))):require(v),m,m.exports);return m.exports;}
  let selected=0,receives=0;const host={memberId:profile.memberScope,currentMember:()=>profile.memberScope,ownerAllowed:()=>true,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=>'LOCAL-TEST-NOT-CREDENTIAL',now:()=>now};
  const gateway=load('memberCourses/nativeGateway.ts').createMemberCourseGateway({gpsCoursePrepare:async config=>{selected=ids.indexOf(config.course.providerId);return{ready:true,ticket:'LOCAL-'+selected,publicId:ids[selected],courseName:'LOCAL TEST FIXTURE '+selected,policySHA256:inputs[selected].envelope.coursePolicySHA256};},gpsCourseReceive:async()=>{receives++;return{...resolved[selected],envelope:inputs[selected].envelope,peerVerified:true,identityVerified:true,statusUntil:now+30000,temporaryInactiveAllowed:true};},gpsCourseStatus:async()=>({active:true,publicId:ids[selected],policySHA256:inputs[selected].envelope.coursePolicySHA256,validUntil:now+30000}),gpsCourseClear:async()=>{}},host);
  try{for(let i=0;i<2;i++){gateway.clear();const course={key:'LOCAL-'+i,name:'LOCAL TEST FIXTURE',city:'',state:'',source:'course-api',course:{id:ids[i]}},ready=await gateway.readiness(course);assert.ok(ready.ready);const map=await gateway.receive(course,ready.ticket);assert.equal(map.holes().length,18);for(let n=1;n<=18;n++){assert.ok(map.selectHole(n));assert.equal(map.session.read().selection.holeNumber,n);assert.ok(map.session.read().outlines.every(c=>c.fill==='none'&&!c.pointsModified));}}assert.equal(receives,2);}finally{gateway.dispose();}

 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
