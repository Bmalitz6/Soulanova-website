import test from 'node:test';
import assert from 'node:assert/strict';
import fs,{mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Buffer} from 'node:buffer';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash,sign} from 'node:crypto';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../soulgolf/licensedWatchScorecardV2.ts',import.meta.url),'utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const now=Date.now();
const context={now,memberScope:'member-a',phoneInstallationScope:'phone-a',watchInstallationScope:'watch-a',pairingBindingSHA256:'a'.repeat(64),pairGeneration:2,pairRevision:4,roundId:'round-a',roundRevision:8,courseId:'course-a',teeId:'tee-blue',holeId:'hole-4',afterSequence:4,afterPairRevision:3,afterRoundRevision:7};
const allowedFields=['course.id','course.name','tee.id','tee.name','hole.id','hole.number','hole.par','hole.scorecardDistance','hole.distanceUnit'];
const payload=()=>({schemaVersion:'soulgolf.scorecard-watch.v2',memberScope:'member-a',phoneInstallationScope:'phone-a',watchInstallationScope:'watch-a',pairingBindingSHA256:'a'.repeat(64),pairGeneration:2,pairRevision:4,roundId:'round-a',roundRevision:8,sequence:5,
 course:{id:'course-a',name:'Synthetic Test Course'},tee:{id:'tee-blue',name:'Blue'},hole:{id:'hole-4',number:4,par:4,scorecardDistance:355,distanceUnit:'yd'},
 sourcePermissionSHA256:'b'.repeat(64),sourceAcquisitionSHA256:'c'.repeat(64),sourceNormalizedSHA256:'d'.repeat(64),sourceFetchedAt:now-1000,sourceExpiresAt:now+300000,accessValidUntil:now+240000,entitlementRevision:7,providerUpdateRevision:3,issuedAt:now,expiresAt:now+120000,allowedFields,watchPersistence:false,serverPersistence:false,providerRequests:0,paidRequestsAuthorized:0});
const envelopeFor=p=>({algorithm:'ECDSA-SHA256',payloadBase64:Buffer.from(JSON.stringify(p)).toString('base64'),signatureBase64:'AA=='});

test('signed permission inspector enforces schema, exact scope, source and selection bindings',()=>{
 const mod={exports:{}};const requireMock=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{},Platform:{OS:'ios'}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:false}:id==='./watchPairingEnrollmentV1'?{readVerifiedPairingRecipient:async()=>null}:require(id);
 new Function('require','module','exports','__DEV__',output)(requireMock,mod,mod.exports,false);
 const good=payload();assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor(good),context).sequence,5);
 for(const changes of [{memberScope:'other'},{phoneInstallationScope:'other'},{watchInstallationScope:'other'},{pairingBindingSHA256:'e'.repeat(64)},{roundId:'other'},{course:{...good.course,id:'other'}},{tee:{...good.tee,id:'other'}},{hole:{...good.hole,id:'other'}},{sourceExpiresAt:now-1},{expiresAt:now+250000},{allowedFields:['course.name']},{watchPersistence:true},{serverPersistence:true},{providerRequests:1},{paidRequestsAuthorized:1}]) {
   const candidate={...good,...changes};assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor(candidate),context),null);
 }
 for(const key of ['pairGeneration','pairRevision','roundRevision']){const malformed={...good};delete malformed[key];assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor(malformed),context),null);}
 assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor({...good,unrecognizedRevision:1}),context),null);
 assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor({...good,pairRevision:3}),{...context,pairRevision:3,afterPairRevision:4}),null);
 assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor({...good,roundRevision:7}),{...context,roundRevision:7,afterRoundRevision:8}),null);
 assert.equal(mod.exports.inspectSignedScorecardPermission(envelopeFor({...good,pairGeneration:3}),context),null);
});

test('malformed, expired and replayed envelopes fail structural checks; cryptographic tampering is rejected by Watch native verification',()=>{
 const mod={exports:{}};const requireMock=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{},Platform:{OS:'ios'}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:false}:id==='./watchPairingEnrollmentV1'?{readVerifiedPairingRecipient:async()=>null}:require(id);
 new Function('require','module','exports','__DEV__',output)(requireMock,mod,mod.exports,false);
 const good=payload(),signed=envelopeFor(good);assert.ok(mod.exports.inspectSignedScorecardPermission(signed,context));
 const changed=payload();changed.hole.par=5;assert.equal(mod.exports.inspectSignedScorecardPermission({...signed,payloadBase64:Buffer.from(JSON.stringify(changed)).toString('base64')},context).hole.par,5);
 assert.equal(mod.exports.inspectSignedScorecardPermission({...signed,signatureBase64:'%%%bad%%% '},context),null);
 assert.equal(mod.exports.inspectSignedScorecardPermission(signed,{...context,afterSequence:5}),null);
 const digest=`${good.sequence}:${good.issuedAt}:${good.sourceNormalizedSHA256}`;
 assert.equal(mod.exports.inspectSignedScorecardPermission(signed,{...context,seenDigests:[digest]}),null);
});

test('native Watch verifier validates genuine ECDSA envelope and rejects tampering, expiry, identity mismatch and replay',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'soulgolf-scorecard-v2-'));
 try {
  execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,'ca.key')]);
  execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',path.join(dir,'ca.key'),'-subj','/CN=SOULGOLF-SYNTHETIC-SCORECARD-V2','-days','1','-outform','DER','-out',path.join(dir,'ca.der')]);
  const key=readFileSync(path.join(dir,'ca.key')),der=readFileSync(path.join(dir,'ca.der')),p=payload(),bytes=Buffer.from(JSON.stringify(p));
  const signed={algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,key).toString('base64')};
  const pin=createHash('sha256').update(der).digest('hex');
  const cases=[
   {name:'valid',accept:true,envelope:signed,context},
   {name:'tampered bytes',accept:false,envelope:{...signed,payloadBase64:Buffer.from(JSON.stringify({...p,hole:{...p.hole,par:5}})).toString('base64')},context},
   {name:'expired',accept:false,envelope:signPayload({...p,expiresAt:now-1})},
   {name:'wrong member',accept:false,envelope:signPayload({...p,memberScope:'member-b'}),context:{...context,memberScope:'member-a'}},
   {name:'wrong phone',accept:false,envelope:signPayload({...p,phoneInstallationScope:'phone-b'})},
   {name:'wrong watch',accept:false,envelope:signPayload({...p,watchInstallationScope:'watch-b'})},
   {name:'wrong pairing',accept:false,envelope:signPayload({...p,pairingBindingSHA256:'e'.repeat(64)})},
   {name:'wrong round',accept:false,envelope:signPayload({...p,roundId:'round-b'})},
   {name:'missing pair generation',accept:false,envelope:signPayload(without(p,'pairGeneration'))},
   {name:'missing pair revision',accept:false,envelope:signPayload(without(p,'pairRevision'))},
   {name:'missing round revision',accept:false,envelope:signPayload(without(p,'roundRevision'))},
   {name:'wrong pair generation',accept:false,envelope:signPayload({...p,pairGeneration:3})},
   {name:'boolean pair revision',accept:false,envelope:signPayload({...p,pairRevision:true})},
   {name:'stale pair revision',accept:false,envelope:signPayload({...p,pairRevision:3}),context:{...context,pairRevision:3,afterPairRevision:4}},
   {name:'stale round revision',accept:false,envelope:signPayload({...p,roundRevision:7}),context:{...context,roundRevision:7,afterRoundRevision:8}},
   {name:'wrong course',accept:false,envelope:signPayload({...p,course:{...p.course,id:'course-b'}})},
   {name:'wrong tee',accept:false,envelope:signPayload({...p,tee:{...p.tee,id:'tee-red'}})},
   {name:'wrong hole',accept:false,envelope:signPayload({...p,hole:{...p.hole,id:'hole-5'}})},
   {name:'stale sequence',accept:false,envelope:signed,context:{...context,afterSequence:5}},
   {name:'replayed digest',accept:false,envelope:signed,context:{...context,seenDigests:[createHash('sha256').update(bytes).digest('hex')]}},
  ];
  function without(value,key){const copy={...value};delete copy[key];return copy;}
  function signPayload(value){const data=Buffer.from(JSON.stringify(value));return{algorithm:'ECDSA-SHA256',payloadBase64:data.toString('base64'),signatureBase64:sign('sha256',data,key).toString('base64')};}
  const json={pin,certificateDERBase64:der.toString('base64'),cases:cases.map(c=>({name:c.name,accept:c.accept,envelope:c.envelope,context:c.context??context}))};
  const input=path.join(dir,'cases.json'),binary=path.join(dir,'watch-v2-harness');writeFileSync(input,JSON.stringify(json),{mode:0o600});
  const repo=path.resolve(new URL('../..',import.meta.url).pathname);
  execFileSync('/usr/bin/swiftc',['watchos/WorkoutTimeline.swift','mobile-app/tests/native-scorecard-watch-v2/main.swift','-o',binary],{cwd:repo,stdio:'pipe'});
  const result=execFileSync(binary,[input],{encoding:'utf8'});assert.match(result,/PASS: 20/);assert.match(result,/synthetic 18-hole receiver sequence, fixed fictional facts, identity rejection and replay reset/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});

test('iPhone adapter remains default-off and sends licensed packets only through the dedicated native message method',()=>{
 assert.match(source,/EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED==='true'/);
 assert.match(source,/sendLicensedGolfScorecardV2/);
 assert.doesNotMatch(source,/applicationContext|transferUserInfo|sendMessageData/);
 const native=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 assert.match(native,/sendLicensedGolfScorecardV2/);assert.match(native,/#if SOULGOLF_OWNER_FIELD_TEST/);
 assert.match(native,/WCSession\.default\.isReachable/);assert.match(native,/WCSession\.default\.sendMessage\(payload/);
 assert.match(native,/SecKeyVerifySignature\(key, \.ecdsaSignatureMessageX962SHA256/);
 assert.match(native,/verifyLicensedScorecardV2\(envelope, context: context, owner: owner, pair: pair\)/);
 assert.match(native,/payload\["memberScope"\] as\? String == owner/);
 assert.match(native,/pairGeneration.*pairRevision.*roundRevision/);
 assert.doesNotMatch(native,/transferUserInfo\(payload|updateApplicationContext\(payload|transferFile\(/);
 const watch=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 assert.match(watch,/soulgolf\.scorecard-watch\.v2/);assert.match(watch,/session\.isReachable/);
 assert.doesNotMatch(watch,/if !session\.isReachable \{[^}]*clearLicensedScorecardV2/,'temporary reachability loss must not discard a still-valid volatile authorization');
 assert.match(watch,/clearLicensedScorecardV2\("Licensed scorecard expired/);
 assert.match(watch,/licensedScorecardV2ForDisplay/,'Watch UI checks hard expiry before presenting temporary licensed facts');
 assert.match(watch,/clearLicensedScorecardV2\("Member changed/);
 assert.match(watch,/pairGeneration.*pairRevision.*roundRevision/);
 assert.doesNotMatch(watch,/licensedScorecardV2[^\n]*UserDefaults|UserDefaults[^\n]*licensedScorecardV2|SoulGolfWatchVault[^\n]*licensedScorecardV2/);
 const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityBridge.m',import.meta.url),'utf8');
 assert.match(bridge,/sendLicensedGolfScorecardV2/);
});
