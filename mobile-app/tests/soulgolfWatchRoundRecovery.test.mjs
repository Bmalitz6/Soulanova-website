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
 assert.match(host,/\},\[watchRoundRetry,memberId,restoreWatchRoundIntent,runtime\]\);/);
 assert.match(host,/watchRoundRetry\.setIntent\(\{memberId,roundId:round\.id/);
 assert.match(host,/AppState\.currentState!==\s*'active'\).*phone_not_foregrounded/s);
 assert.ok(host.includes("recordWatchV3Diagnostic(memberId,'app_foregrounded','coordinator_resume_requested');watchRoundRetry.foregrounded();"));
 assert.ok(host.includes("void restoreWatchRoundIntent('phone-foreground')"));
 assert.match(host,/readReadyStonyFordRoundForWatch\(storage/);
 assert.match(host,/roundId:current\?\.roundId/);
 assert.doesNotMatch(host,/restoreWatchRoundIntent[\s\S]{0,1800}\.start\(round/);
 const native=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const watch=fs.readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 assert.match(watch,/static func announce\(_ session: WCSession\)/);
 assert.match(native,/if accepted \{ DispatchQueue\.main\.async \{ self\.publishStatus\(\) \} \}/);
 assert.match(native,/SoulGolfPairedWatch\.receive\(message, session: session\)/);
});
