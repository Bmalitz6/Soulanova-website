import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Buffer} from 'node:buffer';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash,sign} from 'node:crypto';

const sha=value=>createHash('sha256').update(value).digest('hex');
const canonicalId=id=>typeof id==='string'?`S${Buffer.byteLength(id)}:${id}`:`N${id}`;
const holes=Array.from({length:18},(_,i)=>({id:`fixture-hole-${i+1}`,number:i+1,par:[4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4][i],scorecardDistance:320+i*5,distanceUnit:'yd'}));
const holesSnapshotSHA256=sha(`soulgolf.scorecard-watch.v2.round18.snapshot.v1\n${holes.map(h=>`${h.number}\t${canonicalId(h.id)}\t${h.par}\t${h.scorecardDistance*1000}\t${h.distanceUnit}\n`).join('')}`);
const attribution={providerName:'Synthetic fixture provider',disclosure:'Fictional test facts only.'};
const now=Date.now();
function permission(overrides={}){
 const p={schemaVersion:'soulgolf.scorecard-watch.v2',deliveryMode:'round18-scorecard',challengeId:'fixturechallenge_123456',challengePayloadSHA256:'e'.repeat(64),memberScope:'member-owner',phoneInstallationScope:'phone-install-1',phoneCertificateSHA256:'f'.repeat(64),watchInstallationScope:'watch-install-1',pairingBindingSHA256:'a'.repeat(64),pairGeneration:1,pairRevision:2,roundId:'round-abc',roundRevision:0,sequence:7,course:{id:'fixture-course',name:'Fictional 18'},tee:{id:'fixture-tee-blue',name:'Blue'},holes,holesSnapshotSHA256,attribution,assetReferences:[],sourcePermissionSHA256:'1'.repeat(64),attributionEnvelopeSHA256:'1'.repeat(64),attributionSourceEvidenceSHA256:'9'.repeat(64),sourceAcquisitionSHA256:'2'.repeat(64),sourceNormalizedSHA256:'3'.repeat(64),sourceFetchedAt:now-5000,sourceExpiresAt:now+600000,accessValidUntil:now+500000,pairValidUntil:now+400000,roundValidUntil:now+300000,entitlementAccessUntil:now+250000,challengeExpiresAt:now-1000,entitlementRevision:4,providerUpdateRevision:0,issuedAt:now-2000,expiresAt:now+250000,allowedFields:['course.id','course.name','tee.id','tee.name','holes[].id','holes[].number','holes[].par','holes[].scorecardDistance','holes[].distanceUnit','attribution.providerName','attribution.disclosure','assetReferences'],watchPersistence:false,serverPersistence:false,providerRequests:0,paidRequestsAuthorized:0,...overrides};
 return p;
}
function transport(p){return{memberScope:p.memberScope,phoneInstallationScope:p.phoneInstallationScope,watchInstallationScope:p.watchInstallationScope,pairingBindingSHA256:p.pairingBindingSHA256,pairGeneration:p.pairGeneration,pairRevision:p.pairRevision,roundId:p.roundId,roundRevision:p.roundRevision,courseId:String(p.course.id),teeId:String(p.tee.id),sequence:p.sequence,holesSnapshotSHA256:p.holesSnapshotSHA256,sourcePermissionSHA256:p.sourcePermissionSHA256,sourceAcquisitionSHA256:p.sourceAcquisitionSHA256,sourceNormalizedSHA256:p.sourceNormalizedSHA256,attributionEnvelopeSHA256:p.attributionEnvelopeSHA256,attributionSourceEvidenceSHA256:p.attributionSourceEvidenceSHA256,entitlementRevision:p.entitlementRevision,providerUpdateRevision:p.providerUpdateRevision,sourceExpiresAt:p.sourceExpiresAt,accessValidUntil:p.accessValidUntil,pairValidUntil:p.pairValidUntil,roundValidUntil:p.roundValidUntil,entitlementAccessUntil:p.entitlementAccessUntil,expiresAt:p.expiresAt};}

test('Watch V2 round18 verifies recipient-bound signed packets, attribution evidence, expiry, replay and all 18 facts',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'soulgolf-round18-'));
 try{
  execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,'key.pem')]);
  execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',path.join(dir,'key.pem'),'-subj','/CN=Synthetic Round18 Authority','-days','1','-outform','DER','-out',path.join(dir,'cert.der')]);
  const key=readFileSync(path.join(dir,'key.pem')),der=readFileSync(path.join(dir,'cert.der')),pin=sha(der);
  function signed(p){const bytes=Buffer.from(JSON.stringify(p));return{algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,key).toString('base64')};}
  const base=permission();
  const cases=[];
  function add(name,p=base,{context=transport(p),afterSequence=0,afterPairRevision=0,afterRoundRevision=0,seenDigests=[],expect=true,expectedMember='member-owner',mutateEnvelope=false}={}){
   const bytes=Buffer.from(JSON.stringify(p)),payloadDigest=sha(bytes);
   let envelope=signed(p);
   if(mutateEnvelope){const altered={...p,holes:p.holes.map((h,i)=>i===0?{...h,par:5}:h)};envelope={...envelope,payloadBase64:Buffer.from(JSON.stringify(altered)).toString('base64')};}
   cases.push({name,accept:expect,envelope,context,expected:{...context,now,afterSequence,afterPairRevision,afterRoundRevision,seenDigests,memberScope:expectedMember,watchInstallationScope:'watch-install-1',pairingBindingSHA256:'a'.repeat(64)}});
   return payloadDigest;
  }
  const validDigest=add('valid-issued-permission-remains-valid-after-short-challenge-expiry');
  add('tampered-envelope',base,{mutateEnvelope:true,expect:false});
  add('wrong-member-context',base,{context:{...transport(base),memberScope:'member-other'},expect:false});
  add('wrong-watch',permission({watchInstallationScope:'watch-other'}),{expect:false});
  add('wrong-pair-binding',permission({pairingBindingSHA256:'b'.repeat(64)}),{expect:false});
  add('wrong-course-context',base,{context:{...transport(base),courseId:'other-course'},expect:false});
  add('wrong-tee-context',base,{context:{...transport(base),teeId:'other-tee'},expect:false});
  add('wrong-source-hash',base,{context:{...transport(base),sourceNormalizedSHA256:'4'.repeat(64)},expect:false});
  add('missing-attribution-evidence',permission({attributionSourceEvidenceSHA256:undefined}),{context:transport(base),expect:false});
  add('attribution-envelope-not-source-permission',permission({attributionEnvelopeSHA256:'8'.repeat(64)}),{expect:false});
  add('wrong-attribution-evidence-context',base,{context:{...transport(base),attributionSourceEvidenceSHA256:'8'.repeat(64)},expect:false});
  add('wrong-snapshot-hash',base,{context:{...transport(base),holesSnapshotSHA256:'5'.repeat(64)},expect:false});
  add('replay-sequence',base,{afterSequence:7,expect:false});
  add('replayed-payload',base,{seenDigests:[validDigest],expect:false});
  add('stale-pair-revision',base,{afterPairRevision:3,expect:false});
  add('stale-round-revision',base,{afterRoundRevision:1,expect:false});
  add('tampered-hole-snapshot',permission({holes:base.holes.map((h,i)=>i===0?{...h,scorecardDistance:h.scorecardDistance+1}:h)}),{expect:false});
  add('unapproved-assets',permission({assetReferences:['https://example.invalid/hole.png']}),{expect:false});
  for(const field of ['sourceExpiresAt','accessValidUntil','pairValidUntil','roundValidUntil','entitlementAccessUntil']){
   const p={...base,[field]:now-1};p.expiresAt=Math.min(p.sourceExpiresAt,p.accessValidUntil,p.pairValidUntil,p.roundValidUntil,p.entitlementAccessUntil);
   add(`expired-${field}`,p,{expect:false});
  }
  const input=path.join(dir,'cases.json'),binary=path.join(dir,'round18-harness');
  writeFileSync(input,JSON.stringify({pin,certificateDERBase64:der.toString('base64'),cases}),{mode:0o600});
  const repo=path.resolve(new URL('../..',import.meta.url).pathname);
  execFileSync('/usr/bin/swiftc',['watchos/WorkoutTimeline.swift','mobile-app/tests/native-scorecard-watch-round18/main.swift','-o',binary],{cwd:repo,stdio:'pipe'});
  assert.match(execFileSync(binary,[input],{encoding:'utf8'}),/PASS: 23 signed round18 receiver cases/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('round18 Watch remains separate from synthetic route and licensed transfer remains default-off',()=>{
 const watch=readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 assert.match(watch,/action\"\] as\? String == \"upsertRound18\"/);
 assert.match(watch,/GolfLicensedScorecardV2\.decodeRound18\(envelope, transportContext: context/);
 assert.match(watch,/licensedScorecardV2 = value/);
 assert.match(watch,/licensedScorecardV2Sequence = value\.sequence/);
 assert.match(watch,/Licensed Watch V2 is disabled in this build/);
 assert.match(watch,/min\(value\.expiresAt, value\.sourceExpiresAt, value\.accessValidUntil, value\.pairValidUntil, value\.roundValidUntil, value\.entitlementAccessUntil\)/);
 assert.match(watch,/applicationContext|transferUserInfo/); // existing unrelated workout transport remains
 assert.doesNotMatch(watch,/licensedScorecardV2[^\n]*UserDefaults|UserDefaults[^\n]*licensedScorecardV2|SoulGolfWatchVault[^\n]*licensedScorecardV2/);
 const identity=readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 assert.match(identity,/static func existingScope\(\)/);
 const sender=readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 assert.match(sender,/\["upsert", "upsertRound18", "clear"\]/);
 assert.match(sender,/verifyLicensedScorecardRound18\(envelope, context: context, owner: owner, pair: pair\)/);
 assert.match(sender,/if action != "upsertRound18"[\s\S]*?pairing-challenge-stale/); // signed round lease uses its own expiry, not the legacy 120s challenge window
 assert.match(sender,/WCSession\.default\.sendMessage\(payload/);
 assert.match(sender,/SoulGolfLicensedScorecardWatchV2Enabled/);
 const view=readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 assert.match(view,/if let scorecard = golf\.licensedScorecardV2/);
 const card=view.slice(view.indexOf('struct GolfLicensedScorecardV2WatchCard: View {'),view.indexOf('\nextension SoulWalkWorkout: HKLiveWorkoutBuilderDelegate'));
 assert.match(card,/ForEach\(1\.\.\.18/);assert.match(card,/enum Page: Int \{ case holeMap, distances, scorecard \}/);assert.match(card,/TabView\(selection: \$page\)/);
 assert.match(card,/store\.append\(event\)/);assert.match(card,/store\.read\(roundId: snapshot\.roundId\)/);
 assert.match(card,/Published scorecard distance · not live GPS/);assert.match(card,/No authorized hole illustration is included in this packet/);
});

test('round18 signed packet adapter binds the active round and verified recipient before native delivery',async()=>{
 const source=readFileSync(new URL('../soulgolf/licensedWatchScorecardV2.ts',import.meta.url),'utf8');
 const ts=await import('typescript'),output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const prior=process.env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED;process.env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED='true';
 const binding={watchInstallationScope:'watch-install-1',pairingBindingSHA256:'a'.repeat(64)};const messages=[];
 const module={exports:{}};const requireMock=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:{SoulWalkWatchConnectivityModule:{sendLicensedGolfScorecardV2:async message=>{messages.push(message);return{accepted:true};}}},Platform:{OS:'ios'}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:true}:id==='./watchPairingEnrollmentV1'?{readVerifiedPairingRecipient:async()=>binding}:require(id);
 try{
  new Function('require','module','exports','__DEV__',output)(requireMock,module,module.exports,false);
  const now=Date.now(),context={memberScope:'member-owner',phoneInstallationScope:'phone-install-1',watchInstallationScope:binding.watchInstallationScope,pairingBindingSHA256:binding.pairingBindingSHA256,pairGeneration:1,pairRevision:2,roundId:'round-abc',roundRevision:0,courseId:'course-1',teeId:'tee-1',sequence:3,holesSnapshotSHA256:'b'.repeat(64),sourcePermissionSHA256:'c'.repeat(64),sourceAcquisitionSHA256:'d'.repeat(64),sourceNormalizedSHA256:'e'.repeat(64),attributionEnvelopeSHA256:'c'.repeat(64),attributionSourceEvidenceSHA256:'f'.repeat(64),entitlementRevision:1,providerUpdateRevision:0,sourceExpiresAt:now+90000,accessValidUntil:now+80000,pairValidUntil:now+70000,roundValidUntil:now+60000,entitlementAccessUntil:now+50000,expiresAt:now+50000};
  const input={signedPermission:{algorithm:'ECDSA-SHA256',payloadBase64:'e30=',signatureBase64:'AA=='},context,currentMember:()=>context.memberScope,currentRound:()=>context.roundId,currentSelection:()=>true};
  assert.deepEqual(await module.exports.sendLicensedRound18Permission(input),{accepted:true});
  assert.equal(messages[0].action,'upsertRound18');assert.equal(messages[0].context.roundRevision,0);assert.deepEqual(Object.keys(messages[0]).sort(),['action','context','schemaVersion','signedPermission','type']);
  assert.deepEqual(await module.exports.sendLicensedRound18Permission({...input,currentRound:()=> 'another-round'}),{accepted:false,reason:'identity-or-round-selection-changed'});
  const expired={...context,roundValidUntil:now-1,expiresAt:now-1};assert.deepEqual(await module.exports.sendLicensedRound18Permission({...input,context:expired}),{accepted:false,reason:'round18-context-invalid'});
  assert.equal(messages.length,1);
 }finally{if(prior===undefined)delete process.env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED;else process.env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED=prior;}
});
