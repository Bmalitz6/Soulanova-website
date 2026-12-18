import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import fs from 'node:fs';
import ts from 'typescript';
import {programVisualSource} from './support/programVisualSource.mjs';
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const between=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b);};

function loadProjection(){
 const file=new URL('../soulgolf/memberCourseV2HoleProjection.ts',import.meta.url);
 const source=fs.readFileSync(file,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};new Function('module','exports','require',js)(module,module.exports,name=>{assert.equal(name,'./outlinesV1/nativeClient');return{utf8Bytes:value=>new TextEncoder().encode(value)};});return module.exports;
}

test('V2 hole projection emits native reference-role keys and preserves verified selected-hole facts',()=>{
 const {buildMemberCourseV2HoleProjection}=loadProjection();
 const tee={latitude:41.501,longitude:-74.225},approach={latitude:41.502,longitude:-74.226},green={latitude:41.503,longitude:-74.227};
 const view={courseName:'Stony Ford Golf Course',holeId:817,holeNumber:1,par:4,allocation:7,cardDistance:412,
  tee,approach,green,chains:[{key:'line-1',kind:'FairwayTrace',points:[tee,green]},{key:'excluded',kind:'Unknown',points:[]}]};
 const projection=buildMemberCourseV2HoleProjection(view,'White');
 assert.deepEqual(Object.keys(projection).sort(),['chains','courseName','handicap','holeId','holeNumber','par','publishedDistance','publishedUnit','references','teeName'].sort());
 assert.deepEqual(projection.references,{'tee-reference':tee,'approach-reference':approach,'green-reference':green});
 assert.deepEqual(Object.keys(projection.references).sort(),['approach-reference','green-reference','tee-reference']);
 assert.equal(projection.teeName,'White');assert.equal(projection.holeNumber,1);assert.equal(projection.handicap,7);
 assert.equal(projection.publishedDistance,412);assert.equal(projection.chains.length,1);
 const native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
 const sender=between(native,'@objc func memberCourseV2SendWatch','@objc func completeCourseRecordEvent');
 assert.ok(sender.includes('Set(refs.keys).isSubset(of:["tee-reference","approach-reference","green-reference"])'));
 const validator=between(native,'private func memberCourseV2ProjectionMatchesSource','/// Sends one selected hole directly');
 assert.ok(validator.includes('Set(actualRefs.keys).isSubset(of:["tee-reference","approach-reference","green-reference"])'));
});

test('Watch projection carries the same attributed FairwayMapper thumbnail geometry separately from STRACKA hole facts',()=>{
 const {buildMemberCourseV2HoleProjection}=loadProjection(),now=Date.now();
 const view={publicId:'UNSEEN-PROVIDER-COURSE-42',courseId:'3182',teeId:'497961',courseName:'Example Course',holeId:77,holeNumber:1,displayUntil:90_000,par:4,allocation:3,cardDistance:401,tee:null,approach:null,green:null,chains:[]};
 const geometry={courseId:view.publicId,scope:'hole-one',sourceSHA256:'a'.repeat(64),fetchedAt:now-100,expiresAt:now+50_000,attribution:'© OpenStreetMap contributors · ODbL 1.0',features:[{type:'Feature',properties:{source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0',hole:1,kind:'fairway'},geometry:{type:'Polygon',coordinates:[[[ -74.2,41.4],[-74.19,41.4],[-74.19,41.41],[-74.2,41.4]]]}}]};
 const projected=buildMemberCourseV2HoleProjection(view,'White',geometry);
 assert.equal(projected.fairwayMapperThumbnail.courseId,view.publicId);assert.equal(projected.fairwayMapperThumbnail.attribution,geometry.attribution);
 assert.equal(projected.fairwayMapperThumbnail.shapes[0].kind,'fairway');assert.equal(projected.fairwayMapperThumbnail.shapes[0].closed,true);
 assert.equal(projected.par,4);assert.equal(projected.publishedDistance,401,'FairwayMapper does not replace the licensed scorecard fact');
 assert.equal(buildMemberCourseV2HoleProjection(view,'White',{...geometry,courseId:'OTHER'}).fairwayMapperThumbnail,undefined);
 assert.equal(buildMemberCourseV2HoleProjection(view,'White',{...geometry,expiresAt:now}).fairwayMapperThumbnail,undefined);
 const native=read('../ios/mobileapp/SoulGolfTransientModule.swift'),watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 assert.match(native,/memberCourseV2FairwayMapperThumbnailValid/);assert.match(watch,/parsed\.courseId==publicId/);assert.match(watch,/fairwayMapperThumbnail:fairwayMapperThumbnail/);
});

test('V2 Watch scoring uses three swipe pages and an authenticated round-bound next-hole request',()=>{
 const pages=read('../../watchos/SoulGolfRoundPages.swift'),screen=read('../../watchos/SoulGolfVerifiedRoundScreen.swift');
 assert.match(pages,/gps\.tag\(0\)/);assert.match(pages,/sheet\("Score"[\s\S]*?counter\("Total strokes"[\s\S]*?counter\("Putts"/);
 assert.match(pages,/sheet\("Sand & Penalties"[\s\S]*?counter\("Bunker shots"[\s\S]*?counter\("Penalty strokes"/);
 assert.match(pages,/Save & Next Hole/);assert.equal((pages.match(/\.tag\([0-9]\)/g)||[]).length,3,'hole, score and penalty/sand are distinct swipe pages');
 assert.match(screen,/soulgolf-round-next-hole-v1/);assert.match(screen,/"currentHole":hole\.holeNumber/);assert.match(screen,/"nextHole":hole\.holeNumber\+1/);
 const module=read('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift'),receiver=between(module,'private func receiveSoulGolfNextHoleRequest','private func receiveSoulGolfRoundEvent');
 for(const field of ['binding.memberScope==member','binding.publicId==publicId','binding.courseId==courseId','binding.teeId==teeId','binding.holeNumber==currentHole','hasListeners'])assert.ok(receiver.includes(field),`next-hole request validates ${field}`);
 assert.match(module,/onSoulGolfRoundNextHole/);
 assert.match(module,/pendingGolfNextHoleReplies/);assert.match(module,/phone_navigation_timeout/);assert.match(module,/completeGolfNextHoleRequest/);
 assert.doesNotMatch(module,/replyHandler\(\["accepted": receiveSoulGolfNextHoleRequest/,'Watch success waits for the JS navigation result');
 const memberCourses=read('../soulgolf/memberCourses/MemberCoursesScreen.tsx'),screenPhone=read('../soulgolf/satellite/SatelliteCourseScreen.tsx');
 assert.match(memberCourses,/addListener\('onSoulGolfRoundNextHole'/);assert.match(memberCourses,/completeGolfNextHoleRequest\(requestId,accepted\)/);
 const bridge=read('../ios/mobileapp/SoulWalkWatchConnectivityBridge.m');assert.match(bridge,/RCT_EXTERN_METHOD\(completeGolfNextHoleRequest:\(NSString \*\)requestId accepted:\(BOOL\)accepted resolver:/,'the JS acknowledgment is exported through the React Native Objective-C bridge');
 assert.match(screenPhone,/expectedRoundId:request\.roundId/);
 assert.match(screenPhone,/void persistCurrentMemberPhoneRoundPosition[\s\S]*?map\.selectHole\(request\.nextHole\)[\s\S]*?onWatchNextHoleApplied\?\.\(request\.requestId,true\)/,'success is acknowledged only after the phone round position is persisted');
});

test('round score binding is provider-neutral and V2 sender refreshes selected-hole binding before Watch delivery',()=>{
 const binding=read('../native/SoulGolfRoundBindingStore.swift'),native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
 assert.match(binding,/validPublicId/);assert.doesNotMatch(binding,/2XS4FGGP|2FYFPX7Z/);
 const scoreEvent=read('../native/SoulGolfRoundEvent.swift');assert.match(scoreEvent,/publicId\.range\(of: "\^\[-A-Za-z0-9_:\]\{1,150\}\$"/);assert.doesNotMatch(scoreEvent,/2XS4FGGP|2FYFPX7Z/);
 assert.match(binding,/schemaVersion = \(courseId != nil && teeId != nil && holeNumber != nil\) \? 2 : 1/);
 const sender=between(native,'@objc func memberCourseV2SendWatch','@objc func completeCourseRecordEvent');
 assert.match(sender,/SoulGolfRoundBindingStore/);assert.match(sender,/courseId:courseId,teeId:teeId,holeNumber:holeNumber/);
});

test('same-round restoration waits briefly for its matching cache-map projection and then prepares the exact hole',async()=>{
 const {waitForMemberCourseV2Hole,memberCourseV2HoleFailure}=loadProjection();
 const selection={publicId:'2XS4FGGP',courseId:'3182',teeId:'497961',holeNumber:1};
 const valid={publicId:'2XS4FGGP',courseId:3182,teeId:497961,courseName:'Stony Ford Golf Course',
  holeId:817,holeNumber:1,displayUntil:5000,teeChoices:[{id:497961,name:'White'}],par:4,allocation:7,cardDistance:412,
  tee:{latitude:41.501,longitude:-74.225},approach:null,green:{latitude:41.503,longitude:-74.227},chains:[]};
 let reads=0;
 const result=await waitForMemberCourseV2Hole(()=>++reads<3?null:valid,selection,()=>true,()=>1000,async()=>{});
 assert.equal(reads,3);assert.equal(result.view,valid);assert.equal(result.teeName,'White');
 assert.equal(memberCourseV2HoleFailure(valid,selection,1000),null);
 for(const [field,value,expected] of [
  ['publicId','OTHER','hole_public_id_mismatch'],['courseId',1,'hole_course_id_mismatch'],
  ['teeId',999,'hole_tee_id_mismatch'],['holeNumber',2,'hole_number_mismatch'],
  ['holeId',null,'hole_id_invalid'],['displayUntil',999,'course_data_expired'],
  ['teeChoices',[],'selected_tee_card_missing'],
 ]) assert.equal(memberCourseV2HoleFailure({...valid,[field]:value},selection,1000),expected,field);
 const expired=await waitForMemberCourseV2Hole(()=>valid,selection,()=>true,()=>6000,async()=>{});
 assert.deepEqual(expired,{reason:'course_data_expired'});
 const interrupted=await waitForMemberCourseV2Hole(()=>null,selection,()=>false,()=>1000,async()=>{});
 assert.deepEqual(interrupted,{reason:'round_or_member_changed'});
});

test('V2 iPhone sender reopens the encrypted cache and sends only through live paired WatchConnectivity',()=>{
 const native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
 const sender=between(native,'@objc func memberCourseV2SendWatch','@objc func completeCourseRecordEvent');
 assert.match(sender,/memberCourseV2\.open\(member:member,publicId:publicId\)/);
 assert.match(sender,/memberCourseV2ProjectionMatchesSource\(hole,body:raw/);
 assert.match(sender,/watchDelivery.*paired-device-direct-volatile/);
 assert.match(sender,/watchPersistence.*false/);
 assert.match(sender,/serverPersistence.*false/);
 assert.match(sender,/sourceDataSHA256.*SHA256\.hash\(data:body\)/);
 for(const field of ['roundId','publicId','courseId','teeId','holeNumber','sequence','requestId','courseExpiresAt']) assert.ok(sender.includes(`"${field}"`),`sender packet must bind ${field}`);
 assert.match(sender,/SoulGolfReachableWatchTransport\.send\(payload,on:session\)/);
 assert.match(sender,/soulgolf\.member-course-watch-v2-challenge/);
 assert.doesNotMatch(sender,/transferUserInfo|updateApplicationContext|URLSession|enroll|profile/i);
});

test('Watch receiver verifies provider receipt signature, member/course identity and original expiry before volatile render',()=>{
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 const receiver=between(watch,'private func receiveMemberCourseWatchV2','private func receiveDirectCacheWatchV3');
 for(const condition of ['session === WCSession.default','session.isCompanionAppInstalled','SecKeyVerifySignature','STRACKA_GI','ryan-powell-written-2026-11-25','paired-device-direct-volatile','watchPersistence"] as? Bool==false','serverPersistence"] as? Bool==false','noAITransfer"] as? Bool==true','signed["requestId"] as? String==requestId','message["challenge"] as? String==memberCourseV2Challenge','phoneCacheReopened"] as? Bool==true','now<expires','sequence==memberCourseV2Sequence','memberCourseV2Expiry=Task']) assert.ok(receiver.includes(condition),`missing ${condition}`);
 assert.match(watch,/soulgolf\.member-course-watch-v2-challenge/);
 assert.match(receiver,/publicId\.range\(of:"\^\[-A-Za-z0-9_:\]\{1,150\}\$"/,'the paired Watch accepts provider identities using the shared V2 syntax contract');
 assert.doesNotMatch(receiver,/UserDefaults|SoulGolfWatchVault|FileManager|transferUserInfo|updateApplicationContext/);
});

test('normal Resume uses authenticated local V2 cache transfer without profile renewal or a separate Watch grant',()=>{
 const host=read('../soulgolf/SoulGolfHostScreen.tsx');
 const resume=between(host,'const resumeWatchRoundDelivery=useCallback','const onPhoneRoundResumeRequested');
 assert.match(resume,/watchRoundRetry\.resume\(selected\.intent\)/);
 assert.doesNotMatch(resume,/renewEnrollmentProfile|enrollDevelopmentPairedWatch|prepareDirectCacheWatchV3/);
 assert.match(host,/prepareMemberCourseV2Watch/);
 assert.match(host,/memberCourseV2SendWatch/);
 assert.match(host,/watchRoundRetry\.setHandlers\(\{prepare:prepareMemberCourseV2Watch,deliver:deliverMemberCourseV2Watch\}\)/);
 assert.match(host,/await waitForMemberCourseV2Hole/,'restored-round preparation waits for the selected local cache projection to publish');
 assert.match(host,/phoneRoundIdentityRef\.current\.roundId===intent\.roundId/,'the local wait remains bound to the same member round');
});

test('stale auth-current snapshot cannot silently stop coordinator startup after Start Round',()=>{
 const host=read('../soulgolf/SoulGolfHostScreen.tsx');
 const resume=between(host,'const resumeWatchRoundDelivery=useCallback','const onPhoneRoundResumeRequested');
 assert.match(resume,/await activeRuntime\.auth\.verify\(\)/,'recheck the live member session before using a potentially stale isCurrent snapshot');
 assert.match(resume,/authenticated_runtime_not_current/);
 assert.match(resume,/member_session_mismatch/);
 assert.match(resume,/active_round_identity_unavailable/);
 assert.match(resume,/recordWatchV3Diagnostic\(memberId,'coordinator_resume_requested'/);
 const prepare=between(host,'const prepareMemberCourseV2Watch=useCallback','const deliverMemberCourseV2Watch=useCallback');
 assert.ok(prepare.indexOf('await activeRuntime.auth.verify()')<prepare.indexOf('!activeRuntime.auth.isCurrent()'),
  'preparation verifies current authentication before checking the cached runtime snapshot');
 for(const reason of ['authenticated_runtime_unavailable','member_auth_verification_failed','authenticated_runtime_not_current',
   'member_session_mismatch','active_round_identity_unavailable','active_round_member_mismatch','active_round_id_mismatch',
   'active_course_selection_mismatch','active_hole_mismatch']) assert.ok(prepare.includes(reason),`preparation reports ${reason}`);
 assert.match(host,/eligible_round_intent_started/,'automatic intent publication reports coordinator startup');
});

test('V2 transfer diagnostics span native send, Watch validation and actual display acknowledgment',()=>{
 const native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
 const sender=between(native,'@objc func memberCourseV2SendWatch','@objc func completeCourseRecordEvent');
 for(const stage of ['v2_cache_reopened','v2_preparation_ready','v2_watch_challenge_sent','v2_watch_challenge_returned',
   'v2_packet_transmission_started','v2_watch_packet_acknowledged','v2_watch_packet_rejected']) assert.ok(sender.includes(stage),`native sender reports ${stage}`);
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 const receiver=between(watch,'private func receiveMemberCourseWatchV2','private func receiveDirectCacheWatchV3');
 for(const stage of ['v2_watch_packet_received','v2_watch_signature_validated','v2_watch_signature_rejected',
   'v2_watch_payload_validated','v2_watch_payload_rejected','v2_watch_display_model_published']) assert.ok(receiver.includes(stage),`Watch receiver reports ${stage}`);
 const view=read('../../watchos/SoulWalkWatchView.swift');
 assert.match(view,/onChange\(of: golf\.memberCourseV2Hole\?\.sequence\)[\s\S]*?showingGolf = true/,
   'a validated packet brings the Golf screen forward automatically');
 assert.match(view,/confirmMemberCourseV2Displayed\(sequence: memberHole\.sequence\)/,
   'display acknowledgment is generated by the member-hole screen, not packet receipt alone');
 const module=read('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
 assert.match(module,/v2_watch_display_confirmed/);
});

test('Watch clears provider course facts on expiry and app background while scoring uses the separate round journal',()=>{
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 assert.match(watch,/clearMemberCourseV2\("Course authorization expired/);
 assert.match(watch,/clearMemberCourseV2\("Course details cleared while SoulGolf was closed/);
 const screen=read('../../watchos/SoulGolfVerifiedRoundScreen.swift');
 assert.match(screen,/SoulGolfRoundJournal/);
 assert.match(screen,/private func save\(_ score/);
});


test('V2 hole selection uses the verified back-nine source tee while retaining stable round tee identity',async()=>{
 const{waitForMemberCourseV2Hole}=loadProjection();
 const source={publicId:'2XS4FGGP',courseId:3182,teeId:497962,courseName:'Stony Ford Golf Course',holeId:910,holeNumber:10,displayUntil:9000,teeChoices:[{id:497962,name:'White'}],par:4,allocation:8,cardDistance:405,tee:null,approach:null,green:null,chains:[]};
 const result=await waitForMemberCourseV2Hole(()=>source,{publicId:'2XS4FGGP',courseId:'3182',teeId:'497962',holeNumber:10},()=>true,()=>1000,async()=>{});
 assert.equal(result.view,source);assert.equal(result.teeName,'White');
});

test('Build 114 Hole 10 packet preparation no longer rejects the paired back-nine tee before native send',async()=>{
 const{waitForMemberCourseV2Hole,memberCourseV2HoleFailure}=loadProjection();
 const {createWatchRoundDeliveryIntent}=programVisualSource(390,844).load('soulgolf/watchRoundIntent.ts');
 const identity={memberId:'member-a',roundId:'round-2XS4FGGP-1795000000-ab12',publicId:'2XS4FGGP',courseId:3182,teeId:497961,backTeeId:497962,hole:10,serverRevision:4};
 const armed=createWatchRoundDeliveryIntent(identity,'member-a');assert.equal(armed.eligible,true);
 const intent=armed.intent,sourceTeeId=intent.holeNumber>=10?(intent.backTeeId??intent.teeId):intent.teeId;
 const source={publicId:intent.publicId,courseId:3182,teeId:497962,courseName:'Stony Ford Golf Course',holeId:910,holeNumber:10,displayUntil:9000,teeChoices:[{id:497962,name:'White'}],par:4,allocation:8,cardDistance:405,tee:null,approach:null,green:null,chains:[]};
 const selection={publicId:intent.publicId,courseId:intent.courseId,teeId:sourceTeeId,holeNumber:intent.holeNumber};
 assert.equal(memberCourseV2HoleFailure(source,selection,1000),null,'source tee identity matches the selected back-nine tee');
 const prepared=await waitForMemberCourseV2Hole(()=>source,selection,()=>true,()=>1000,async()=>{});
 assert.equal('reason'in prepared,false,'Hole 10 progresses past local preparation');
 assert.equal(sourceTeeId,'497962','native sender uses the same verified tee identity as the prepared projection');
 const host=read('../soulgolf/SoulGolfHostScreen.tsx');
 assert.match(host,/const sourceTeeId=intent\.holeNumber>=10\?\(intent\.backTeeId\?\?intent\.teeId\):intent\.teeId/);
 assert.match(host,/teeId:intent\.holeNumber>=10\?\(intent\.backTeeId\?\?intent\.teeId\):intent\.teeId,holeNumber:intent\.holeNumber/);
});

test('size-heavy Hole 18 omits optional outlines while retaining signed facts and reference roles',()=>{
 const {buildMemberCourseV2HoleProjection}=loadProjection();
 const tee={latitude:41.46,longitude:-74.27},green={latitude:41.4612,longitude:-74.2714};
 const chains=Array.from({length:10},(_,i)=>({key:i+':0',kind:'FairwayTrace',
  points:Array.from({length:128},(_,j)=>({latitude:41.46+j*0.00000127,longitude:-74.27+i*0.00000193+j*0.00000141}))}));
 const source={courseName:'Stony Ford Golf Course',holeId:9018,holeNumber:18,par:4,allocation:16,cardDistance:293,tee,green,approach:null,chains};
 const small=buildMemberCourseV2HoleProjection(source,'White');
 assert.equal(small.chainDetail,'omitted-size');
 assert.deepEqual(small.chains,[]);
 assert.deepEqual(small.references,{'tee-reference':tee,'green-reference':green});
 assert.deepEqual([small.holeId,small.holeNumber,small.par,small.handicap,small.publishedDistance],[9018,18,4,16,293]);
 const expanded={...small,chains};delete expanded.chainDetail;
 const bytes=value=>Buffer.byteLength(JSON.stringify(value));
 assert.ok(bytes(expanded)>48_000);
 assert.ok(bytes(small)<48_000);
 console.log('Representative Hole 18 field bytes',JSON.stringify(Object.fromEntries(Object.entries(expanded).map(([key,value])=>[key,bytes(value)]))), 'total',bytes(expanded),'bounded',bytes(small));
 const native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 assert.match(native,/return detail as\? String=="omitted-size" && \(hole\["chains"\] as\? \[\[String:Any\]\]\)\?\.isEmpty==true/);
 assert.match(watch,/rawHole\["chainDetail"\] as\? String=="omitted-size" && rawChains.isEmpty/);
});

test('stale refreshes leave the visible hole intact and cleared displays cannot acknowledge a replay', () => {
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 const receiver=between(watch,'private func receiveMemberCourseWatchV2','let keys:Set<String>=');
 const stale=between(receiver,'guard session === WCSession.default','guard memberCourseV2SourceSignatureValid');
 assert.match(stale,/member-course-v2-stale-delivery/);
 assert.doesNotMatch(stale,/clearMemberCourseV2/);
 const replay=between(watch,'if sequence==memberCourseV2Sequence','if let existing=memberCourseV2MemberScope');
 assert.match(replay,/guard memberCourseV2Hole\?\.sequence == sequence/);
 assert.ok(replay.indexOf('member-course-v2-display-cleared') < replay.indexOf('already-accepted'));
});

test('Watch background keeps only the public hole map and can request a refresh from the paired iPhone', () => {
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 const screen=read('../../watchos/SoulWalkWatchView.swift');
 const phone=read('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
 assert.match(watch,/clearMemberCourseV2\("Course details cleared while SoulGolf was closed\.[^"]*", keepPublicMap: true\)/);
 assert.match(watch,/let deadline = min\(expires, thumbnail.expiresAt\)/);
 assert.match(screen,/let map = golf.publicHoleMap[\s\S]{0,130}SoulGolfPublicHoleMapScreen/);
 const refresh=between(phone,'if message["type"] as? String == "soulgolf.member-course-watch-v2-refresh"','if ["soulgolf-manual-get-v1"');
 assert.match(refresh,/session.isPaired, session.isWatchAppInstalled/);
 assert.match(refresh,/UIApplication.shared.applicationState == .active/);
 assert.match(refresh,/self.sendEvent\(withName: "onSoulGolfWatchRefresh"/);
 assert.match(watch,/keepPublicMap: samePublicHole/);
 assert.match(watch,/thumbnail.scope == "hole-one" && holeNumber == 1/);
 const host=read('../soulgolf/SoulGolfHostScreen.tsx');
 assert.match(host,/subscribeSoulGolfWatchRefresh\(\(\)=>\{void restoreWatchRoundIntent\('watch-refresh'\)/);
});
