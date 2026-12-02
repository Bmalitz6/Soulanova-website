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
const {readReadyStonyFordRoundForWatch,firstUnplayedWatchHole}=module.exports;
const member='11111111-1111-4111-8111-111111111111';
const round=(changes={})=>({id:'round-stony-white',memberId:member,publicId:'2XS4FGGP',courseId:'stony-ford',teeId:'white',courseName:'Stony Ford Golf Course',holesToPlay:18,holes:Array.from({length:18},(_,i)=>({strokes:i===0?5:null,par:null})),serverRevision:9,serverReady:true,...changes});

test('foreground recovery selects only an active, incomplete member-owned READY Stony Ford round',async()=>{
 stored=[round({memberId:'other-member'}),round({id:'completed',completedAt:1}),round({id:'not-ready',serverReady:false}),round()];
 const result=await readReadyStonyFordRoundForWatch({}, {memberId:member,currentMember:()=>member,sessionCurrent:()=>true});
 assert.equal(result.id,'round-stony-white');
 assert.equal(firstUnplayedWatchHole(result),2);
 const exact=await readReadyStonyFordRoundForWatch({}, {memberId:member,roundId:'completed',currentMember:()=>member,sessionCurrent:()=>true});
 assert.equal(exact,null,'recovery cannot switch away from the currently selected round');
});

test('recovery fails closed when the account changes during encrypted journal readback',async()=>{
 stored=[round()];let current=member;
 const result=await readReadyStonyFordRoundForWatch({}, {memberId:member,currentMember:()=>current,sessionCurrent:()=>{current='other-member';return true;}});
 assert.equal(result,null);
});

test('host retries restore after authenticated runtime becomes ready, explicitly arms an existing intent, and blocks background network preparation',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/\},\[watchRoundRetry,memberId,restoreWatchRoundIntent,runtime,diagnosticOnly\]\);/);
 assert.match(host,/watchRoundRetry\.setIntent\(\{memberId,roundId:round\.id/);
 assert.match(host,/AppState\.currentState!==\s*'active'\).*phone_not_foregrounded/s);
 const appStateHandler=host.match(/const appState=AppState\.addEventListener\('change',state=>\{[^\n]+/);
 assert.ok(appStateHandler);
 assert.match(appStateHandler[0],/restoreWatchRoundIntent\('phone-foreground'\)/);
 assert.doesNotMatch(appStateHandler[0],/watchRoundRetry\.foregrounded\(\)/,'foreground retry waits for encrypted round restoration');
 const restoredIntent=host.indexOf('const intentChanged=watchRoundRetry.setIntent({memberId,roundId:round.id');
 const resumeAfterRestore=host.indexOf("if(reason==='phone-foreground'&&!intentChanged)",restoredIntent);
 const foregroundResume=host.indexOf('watchRoundRetry.foregrounded()',resumeAfterRestore);
 assert.ok(restoredIntent>=0&&resumeAfterRestore>restoredIntent&&foregroundResume>resumeAfterRestore,
  'same-intent foreground retry follows authoritative encrypted-round restoration');
 assert.ok(host.includes("recordWatchV3Diagnostic(memberId,'app_foregrounded','coordinator_resume_requested');"));
 assert.match(host,/readReadyStonyFordRoundForWatch\(storage/);
 assert.match(host,/roundId:current\?\.roundId/);
 assert.doesNotMatch(host,/restoreWatchRoundIntent[\s\S]{0,1800}\.start\(round/);
 const native=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const watch=fs.readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 assert.match(watch,/static func announce\(_ session: WCSession\)/);
 assert.match(native,/if accepted \{ DispatchQueue\.main\.async \{ self\.publishStatus\(\) \} \}/);
 assert.match(native,/SoulGolfPairedWatch\.receive\(message, session: session\)/);
});

test('explicit Phone Scorecard Resume invokes the coordinator only after encrypted round recovery',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/const resumeWatchRoundDelivery=useCallback\(\(\)=>\{/);
 assert.match(host,/watchRoundRetry\.resume\(selected\.intent\)/);
 assert.match(host,/recordWatchV3Diagnostic\(memberId,'coordinator_resume_requested'/);
 assert.doesNotMatch(host,/Your round is synced\. Connecting to Apple Watch/,'round server readiness is not a Watch-connection acknowledgement');
 assert.match(host,/Your round is synced to your account\. Watch course delivery has not been confirmed\./);
 assert.match(host,/onResumeRound=\{resumeWatchRoundDelivery\}/);
 const phone=fs.readFileSync(new URL('../soulgolf/PhoneFieldScoring.tsx',import.meta.url),'utf8');
 const resume=phone.slice(phone.indexOf('const resume=useCallback'),phone.indexOf('\n useEffect(()=>{if(!ready||!initialRoundId',phone.indexOf('const resume=useCallback')));
 assert.match(resume,/setActiveRound\(recovered\)[\s\S]*?onResumeRound\?\.\(\)/,'resume must publish the authoritative restored identity before requesting coordinator resume');
 assert.match(phone,/onResumeRound\?:\(\)=>void/);
 // Course preview and read-only history do not call the explicit resume API.
 const preview=host.slice(host.indexOf('const presentDelivered='),host.indexOf('const prepareDirectV3Round='));
 assert.doesNotMatch(preview,/resumeWatchRoundDelivery|\.resume\(/);
});

test('course profile enrollment does not await Watch pairing; Watch preparation still requires confirmed pairing',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 const renewal=host.slice(host.indexOf('const renewEnrollmentProfile='),host.indexOf('const delivered='));
 const watchResume=host.slice(host.indexOf('const resumeWatchRoundDelivery='),host.indexOf('const onPhoneRoundResumeRequested='));
 assert.doesNotMatch(renewal,/enrollDevelopmentPairedWatch/,'profile enrollment and course/cache access are independent of the paired Watch');
 assert.ok(watchResume.indexOf('await renewEnrollmentProfile()')<watchResume.indexOf('enrollDevelopmentPairedWatch'));
 assert.ok(watchResume.indexOf('enrollDevelopmentPairedWatch')<watchResume.indexOf('createWatchRoundDeliveryIntent'));
 assert.match(watchResume,/paired_watch_rebind_not_confirmed/,'Watch delivery remains fail-closed until the current pair is confirmed');
});
