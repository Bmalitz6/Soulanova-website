import test from 'node:test';
import {Buffer} from 'node:buffer';
import ts from 'typescript';
import {createRequire} from 'node:module';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createPublicKey,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const source=path.resolve('../..','SoulGolf-Session5-STRACKA-GPS'),pin='ce12f71';
test('actual Swift verifies committed Session5 signed18 wire and rejects tamper, wrong member, expiry and widened scope',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'session3-native-v2-'));
 try{
  const archive=execFileSync('git',['archive',pin,'developer/session5'],{cwd:source,maxBuffer:20*1024*1024});execFileSync('tar',['-x','-C',dir],{input:archive});
  const {prepareDevelopmentEnrollmentV2}=await import(pathToFileURL(path.join(dir,'developer/session5/development-enrollment-v2.mjs')));
  const nonce='SYNTHETIC-NONCE-0123456789012345678901234567';
  execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out','mock.key'],{cwd:dir,stdio:'ignore'});
  execFileSync('/usr/bin/openssl',['req','-new','-key','mock.key','-out','mock.der','-outform','DER','-subj','/CN='+nonce,'-sha256'],{cwd:dir,stdio:'ignore'});
  const jwk=createPublicKey(execFileSync('/usr/bin/openssl',['req','-inform','DER','-in','mock.der','-pubkey','-noout'],{cwd:dir})).export({format:'jwk'}),hash=createHash('sha256').update(Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')])).digest('hex');
  const request={schemaVersion:'soulgolf.synthetic-enrollment.v1',csrDERBase64:fs.readFileSync(path.join(dir,'mock.der')).toString('base64'),publicKeyX963SHA256:hash,memberScope:'12345678-1234-1234-1234-123456789abc',installationScope:'GPS-'+hash.slice(0,32),enrollmentNonce:nonce};
  const {response}=await prepareDevelopmentEnrollmentV2({dir:path.join(dir,'candidate'),request,host:'192.168.1.50',syntheticFixture:'synthetic-reviewed-18-v1'});
  assert.ok(Buffer.byteLength(JSON.stringify(response))<=65536);assert.ok(Buffer.from(response.signedSession.payloadBase64,'base64').length<=32768);fs.writeFileSync(path.join(dir,'fixture.json'),JSON.stringify(response));
  fs.writeFileSync(path.join(dir,'main.swift'),`import Foundation
import Security
let package=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[1]))) as! [String:Any]
let p=package["profile"] as! [String:Any], s=package["sessionAuthorization"] as! [String:Any]
let ca=SecCertificateCreateWithData(nil,Data(base64Encoded:p["caDERBase64"] as! String)! as CFData)!
try SoulGolfGPSV2.signed(package["signedProfile"],expected:p,ca:ca,limit:16384)
try SoulGolfGPSV2.signed(package["signedSession"],expected:s,ca:ca,limit:32768)
let member=p["memberScope"] as! String, now=package["createdAt"] as! Double
_ = try SoulGolfGPSV2.validate(profile:p,session:s,member:member,now:now)
func rejects(_ body:() throws -> Void){do{try body();fatalError("accepted invalid input")}catch{}}
var changed=s;changed["maximumCredits"]=3
rejects{try SoulGolfGPSV2.signed(package["signedSession"],expected:changed,ca:ca,limit:32768)}
rejects{_ = try SoulGolfGPSV2.validate(profile:p,session:changed,member:member,now:now)}
rejects{_ = try SoulGolfGPSV2.validate(profile:p,session:s,member:"other",now:now)}
rejects{_ = try SoulGolfGPSV2.validate(profile:p,session:s,member:member,now:s["expiresAt"] as! Double)}
var holes=s["permittedHostReviews"] as! [[String:Any]];holes[1]=holes[0];changed=s;changed["permittedHostReviews"]=holes
rejects{_ = try SoulGolfGPSV2.validate(profile:p,session:changed,member:member,now:now)}
changed=s;changed["courseReviewEvidence"]=NSNull()
rejects{_ = try SoulGolfGPSV2.validate(profile:p,session:changed,member:member,now:now)}
print("PASS signed18 plus six rejection cases")
`);
  execFileSync('xcrun',['swiftc','native/SoulGolfGPSHTTPS.swift',path.join(dir,'main.swift'),'-o',path.join(dir,'verify')],{maxBuffer:1024*1024});
  assert.match(execFileSync(path.join(dir,'verify'),[path.join(dir,'fixture.json')],{encoding:'utf8'}),/PASS signed18/);
  const require=createRequire(import.meta.url),cache=new Map(),base=path.resolve('soulgolf/outlinesV1');
  function load(name){const file=path.resolve(base,name);if(cache.has(file))return cache.get(file);const out={exports:{}};cache.set(file,out.exports);new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(v=>v.startsWith('.')?load(path.relative(base,path.resolve(path.dirname(file),v+'.ts'))):require(v),out,out.exports);cache.set(file,out.exports);return out.exports;}
  const {syntheticCourseGPS18}=await import(pathToFileURL(path.join(dir,'developer/session5/gps-synthetic-fixtures.mjs')));
  const {raw}=syntheticCourseGPS18(),body=JSON.stringify({...raw,gpsItems:null,data:gzipSync(Buffer.from(JSON.stringify(raw.gpsItems))).toString('base64')});
  let clock=response.createdAt+1000;const session=response.sessionAuthorization,policy=session.acquisitionReview,authority={scope:'soulgolf.course-outline-ram.v1',courseReviewEvidence:session.courseReviewEvidence,acquisition:policy,permittedHoles:session.permittedHostReviews};
  const review={...policy,fetchedAt:clock},envelope={schemaVersion:'soulgolf.gps-delivery.v1',sourceClass:review.sourceClass,publicId:review.publicId,endpoint:'/courses/getCourseGroupGPS',contractCommit:'19ffb90f05d983eac16194dc87e494bcfdfe38ce',parserCommit:'cbe43755dbffd68a60da860b4db34f17d78e4e88',devicePersistence:false,serverPersistence:false,selection:review.selection,binding:review.binding,fetchedAt:clock,displayUntil:review.displayUntil};let calls=0;
  const client=load('nativeClient.ts').createGPSNativeClient({gpsPrepare:async()=>({ready:true,requiresStatus:true,policy,courseAuthorization:authority}),gpsStatus:async()=>({active:true,validUntil:clock+30000}),gpsReceive:async()=>{calls++;return {body,envelope,review,peerVerified:true,identityVerified:true};},gpsClear:async()=>{}},{memberId:request.memberScope,currentMember:()=>request.memberScope,ownerAllowed:()=>true,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=>'SYNTHETIC',now:()=>clock});
  try{await client.prepare();assert.ok(await client.receive());assert.equal(client.authorizedHoleNumbers().length,18);for(let hole=1;hole<=18;hole++){assert.ok(client.selectHole(hole));const view=client.session.read();assert.equal(view.selection.holeId,100+hole);assert.equal(view.outlines.length,4);assert.equal(view.source.displayUntil,policy.displayUntil);assert.ok(view.outlines.every(v=>v.fill==='none'&&!v.pointsModified));}assert.equal(calls,1);clock+=30001;assert.equal(client.session.read(),null);}finally{client.dispose();}

 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
