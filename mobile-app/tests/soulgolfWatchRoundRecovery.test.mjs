import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../soulgolf/watchRoundRecovery.ts',import.meta.url),'utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const module={exports:{}};
let stored=[];
const require=id=>id==='./roundSync'?{isPhoneRoundServerReady:r=>r.serverReady===true}:id==='./phoneRoundStorage'?{readMemberPhoneRounds:async(_storage,input)=>{if(input.currentMember()!==input.memberId||!input.sessionCurrent())return[];return stored;}}:{};
new Function('require','module','exports',output)(require,module,module.exports);
const {readReadyMemberRoundForWatch,firstUnplayedWatchHole}=module.exports;
const member='11111111-1111-4111-8111-111111111111';
const round=(changes={})=>({id:'round-PROV:CA-204-1733590000000-ab12',memberId:member,publicId:'PROV:CA-204',courseId:'course-204',teeId:'tee-white',courseName:'Independent Test Course',holesToPlay:18,holes:Array.from({length:18},(_,i)=>({strokes:i===0?5:null,par:null})),serverRevision:9,serverReady:true,...changes});

test('foreground recovery selects an active, incomplete member-owned READY round for any provider identity',async()=>{
 stored=[round({memberId:'other-member'}),round({id:'completed',completedAt:1}),round({id:'not-ready',serverReady:false}),round()];
 const result=await readReadyMemberRoundForWatch({}, {memberId:member,currentMember:()=>member,sessionCurrent:()=>true});
 assert.equal(result.id,'round-PROV:CA-204-1733590000000-ab12');
 assert.equal(firstUnplayedWatchHole(result),2);
 const exact=await readReadyMemberRoundForWatch({}, {memberId:member,roundId:'completed',currentMember:()=>member,sessionCurrent:()=>true});
 assert.equal(exact,null,'recovery cannot switch away from the currently selected round');
});

test('recovery fails closed when the account changes during encrypted journal readback',async()=>{
 stored=[round()];let current=member;
 const result=await readReadyMemberRoundForWatch({}, {memberId:member,currentMember:()=>current,sessionCurrent:()=>{current='other-member';return true;}});
 assert.equal(result,null);
});

test('host retries restore after authenticated runtime becomes ready, explicitly arms an existing intent, and blocks background network preparation',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/\},\[memberId,currentMemberId,publishPhoneRoundIdentity,clearFinishedRoundIdentity,watchRoundRetry,diagnosticOnly,runtime,showRestoredRoundOnMap\]\);/);
 assert.match(host,/createWatchRoundDeliveryIntent\(identity,memberId\)[\s\S]*?watchRoundRetry\.setIntent\(selected\.intent\)/);
 assert.match(host,/AppState\.currentState!==\s*'active'\).*phone_not_foregrounded/s);
 const appStateHandler=host.match(/const appState=AppState\.addEventListener\('change',state=>\{[^\n]+/);
 assert.ok(appStateHandler);
 assert.match(appStateHandler[0],/restoreWatchRoundIntent\('phone-foreground'\)/);
 assert.match(host,/queueMicrotask\(\(\)=>\{if\(live\)void restoreWatchRoundIntent\('host-ready'\)/);
 assert.doesNotMatch(appStateHandler[0],/watchRoundRetry\.foregrounded\(\)/,'foreground retry waits for encrypted round restoration');
 const restoredIntent=host.indexOf('const intentChanged=watchRoundRetry.setIntent(selected.intent)');
 const resumeAfterRestore=host.indexOf("if((reason==='phone-foreground'||reason==='watch-refresh')&&!intentChanged)",restoredIntent);
 const foregroundResume=host.indexOf('watchRoundRetry.foregrounded()',resumeAfterRestore);
 assert.ok(restoredIntent>=0&&resumeAfterRestore>restoredIntent&&foregroundResume>resumeAfterRestore,
  'same-intent foreground retry follows authoritative encrypted-round restoration');
 assert.ok(host.includes("recordWatchV3Diagnostic(memberId,'app_foregrounded','coordinator_resume_requested');"));
 assert.match(host,/const rounds=await readMemberPhoneRounds\(storage,\{memberId,currentMember:currentMemberId,sessionCurrent:/,'V2 recovery restores the authenticated member-scoped encrypted phone round');
 assert.match(host,/const round=currentMemberPhoneRound\(rounds,current\?\.roundId\)/,'recovery uses the authoritative active round rather than most recently edited test data');
 assert.match(host,/const hole=fieldRoundCurrentHole\(round\)/,'recovery restores the golfer-selected current hole');
 assert.doesNotMatch(host,/restoreWatchRoundIntent[\s\S]{0,1800}\.start\(round/);
 const native=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const watch=fs.readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 assert.match(watch,/static func announce\(_ session: WCSession\)/);
 assert.match(native,/if accepted \{ DispatchQueue\.main\.async \{ self\.publishStatus\(\) \} \}/);
 assert.match(native,/SoulGolfPairedWatch\.receive\(message, session: session\)/);
});

test('explicit Phone Scorecard Resume invokes the coordinator only after encrypted round recovery',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/const resumeWatchRoundDelivery=useCallback\(\(mapContext\?:WatchCourseMapContext\)=>\{/);
 assert.match(host,/watchRoundRetry\.resume\(selected\.intent\)/);
 assert.match(host,/recordWatchV3Diagnostic\(memberId,'coordinator_resume_requested'/);
 assert.doesNotMatch(host,/Your round is synced\. Connecting to Apple Watch/,'round server readiness is not a Watch-connection acknowledgement');
 assert.match(host,/Your round is synced to your account\. Direct paired-Watch delivery has not yet been confirmed\./);
 assert.match(host,/onResumeRound=\{resumeWatchRoundDelivery\}/);
 const phone=fs.readFileSync(new URL('../soulgolf/PhoneFieldScoring.tsx',import.meta.url),'utf8');
 const resume=phone.slice(phone.indexOf('const resume=useCallback'),phone.indexOf('\n useEffect(()=>{',phone.indexOf('const resume=useCallback')));
 assert.match(resume,/setActiveRound\(recovered\)[\s\S]*?onResumeRound\?\.\(\)/,'resume must publish the authoritative restored identity before requesting coordinator resume');
 assert.match(phone,/onResumeRound\?:\(\)=>void/);
 // Course preview and read-only history do not call the explicit resume API.
 const preview=host.slice(host.indexOf('const presentDelivered='),host.indexOf('const [watchRoundRetry]'));
 assert.doesNotMatch(preview,/resumeWatchRoundDelivery|\.resume\(/);
});

test('V2 course access is independent of legacy enrollment and Watch transfer requires the active paired session',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 const watchResume=host.slice(host.indexOf('const resumeWatchRoundDelivery='),host.indexOf('const onPhoneRoundResumeRequested='));
 assert.doesNotMatch(watchResume,/renewEnrollmentProfile|enrollDevelopmentPairedWatch/,'V2 round delivery does not depend on legacy profile migration or manual Watch rebind');
 const native=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
 const sender=native.slice(native.indexOf('func memberCourseV2SendWatch('),native.indexOf('func completeCourseRecordEvent('));
 assert.match(sender,/session\.isPaired,session\.isWatchAppInstalled,session\.isReachable/,'V2 Watch transfer still requires the actual paired, installed and reachable recipient');
 assert.match(sender,/soulgolf\.member-course-watch-v2-challenge/,'receiver must prove live paired-session possession before packet delivery');
 assert.match(sender,/signed\["watchDelivery"\] as\? String=="paired-device-direct-volatile"/,'the source receipt must expressly permit volatile paired-Watch display');
 assert.match(sender,/signed\["watchPersistence"\] as\? Bool==false/,'licensed course facts remain nonpersistent on Watch');
});

test('background round recovery leaves course browsing in place',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/reason==='host-ready'\|\|reason==='phone-foreground'.*\['development','rounds'\].*showRestoredRoundOnMap\(round,hole\)/,'background round recovery leaves course browsing in place');
});
