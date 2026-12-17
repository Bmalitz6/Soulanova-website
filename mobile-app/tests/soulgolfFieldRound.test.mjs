import fs from 'node:fs';
import test from 'node:test';import assert from 'node:assert/strict';import{programVisualSource}from'./support/programVisualSource.mjs';
const model=()=>programVisualSource().load('soulgolf/fieldRound.ts');
test('field round requires 18 validated tee holes and computes score, relative-to-par and GIR only from entered values',()=>{const{newFieldRound,replaceFieldHole,fieldRoundTotals,isGreenInRegulation}=model();const r=newFieldRound({id:'phone:1795190000000:abc12345',memberId:'member-a',courseId:'course',courseName:'Stony Ford',teeId:'tee',teeName:'Blue',pars:Array(18).fill(4)});assert.throws(()=>newFieldRound({id:'x',memberId:'member-a',courseId:'c',courseName:'c',teeId:'t',teeName:'t',pars:[4]}));let changed=replaceFieldHole(r,0,{strokes:4,putts:2});assert.equal(isGreenInRegulation(changed.holes[0]),true);changed=replaceFieldHole(changed,1,{strokes:5,putts:2});assert.equal(isGreenInRegulation(changed.holes[1]),false);assert.deepEqual(fieldRoundTotals(changed),{played:2,strokes:9,putts:4,relativeToPar:1});assert.equal(changed.holes.length,18);});
test('nine-hole phone rounds use the verified front-nine pars, total correctly, resume, and cannot score holes 10-18',()=>{const{newFieldRound,replaceFieldHole,fieldRoundTotals,validateFieldRound,fieldRoundHoleCount}=model();const r=newFieldRound({id:'phone:1795190000000:abc12345',memberId:'member-a',courseId:'course',courseName:'Stony Ford',teeId:'tee',teeName:'Blue',pars:[4,3,5,4,4,3,5,4,4,4,4,4,4,4,4,4,4,4],holesToPlay:9});assert.equal(fieldRoundHoleCount(r),9);assert.equal(validateFieldRound(r,'member-a').holesToPlay,9);let scored=r;for(let i=0;i<9;i++)scored=replaceFieldHole(scored,i,{strokes:r.pars[i]+1,putts:2});assert.deepEqual(fieldRoundTotals(scored),{played:9,strokes:45,putts:18,relativeToPar:9});assert.throws(()=>replaceFieldHole(scored,9,{strokes:4}),/Invalid hole/);assert.throws(()=>validateFieldRound({...scored,holes:scored.holes.map((hole,i)=>i===9?{...hole,strokes:4}:hole)},'member-a'),/Invalid saved round/);assert.equal(validateFieldRound({...scored,holesToPlay:9,completedAt:'2026-11-24T12:00:00.000Z'},'member-a').completedAt,'2026-11-24T12:00:00.000Z');});
test('legacy saved rounds without a duration remain 18-hole rounds and invalid durations are rejected',()=>{const{newFieldRound,fieldRoundHoleCount,validateFieldRound}=model();const r=newFieldRound({id:'phone:1795190000000:abc12345',memberId:'member-a',courseId:'course',courseName:'Stony Ford',teeId:'tee',teeName:'Blue',pars:Array(18).fill(null)});const legacy={...r};delete legacy.holesToPlay;assert.equal(fieldRoundHoleCount(legacy),18);assert.equal(validateFieldRound(legacy,'member-a').id,r.id);assert.throws(()=>validateFieldRound({...r,holesToPlay:12},'member-a'),/Invalid saved round/);});
test('paired Watch score events reconcile into the phone view only when newer than the member phone edit',()=>{const{newFieldRound,replaceFieldHole,mergeRoundEvents}=model(),sync=programVisualSource().load('soulgolf/roundSync.ts'),base=newFieldRound({id:'round-2XS4FGGP-1795190000000-watch',memberId:'member-a',publicId:'2XS4FGGP',courseId:'course',courseName:'Stony Ford',teeId:'tee',teeName:'Blue',pars:Array(18).fill(4)}),phoneEdit=replaceFieldHole(base,0,{strokes:5,putts:2},new Date(1000).toISOString()),seed=replaceFieldHole(base,0,{strokes:6,putts:2},new Date(2000).toISOString()),phoneEvent=sync.makePhoneRoundEvent(seed,1,'score',2000,2),watchEvent={...phoneEvent,id:'11111111-1111-4111-8111-111111111111',sequence:1,occurredAt:2000,strokes:6};let merged=mergeRoundEvents(phoneEdit,[watchEvent]);assert.equal(merged.holes[0].strokes,6);assert.equal(merged.holes[0].editedAt,2000);const newerPhoneEdit=replaceFieldHole(merged,0,{strokes:4,putts:1},new Date(3000).toISOString());merged=mergeRoundEvents(newerPhoneEdit,[watchEvent]);assert.equal(merged.holes[0].strokes,4);assert.throws(()=>mergeRoundEvents({...base,holesToPlay:9},[{...watchEvent,hole:10}]),/outside the selected round/);});
test('score edits are idempotent by round ID and reject another member or invalid score data',()=>{const{newFieldRound,replaceFieldHole,upsertFieldRound,validateFieldRound}=model();const r=newFieldRound({id:'phone:1795190000000:abc12345',memberId:'member-a',courseId:'course',courseName:'Stony Ford',teeId:'tee',teeName:'Blue',pars:Array(18).fill(null)});const edited=replaceFieldHole(r,0,{strokes:4,putts:2,teeClubId:'7i',fairway:'hit',penalties:1,bunkerShots:0});const one=upsertFieldRound([],edited,'member-a');assert.equal(upsertFieldRound(one,edited,'member-a').length,1);assert.throws(()=>validateFieldRound(edited,'member-b'));assert.throws(()=>replaceFieldHole(edited,18,{strokes:5}));assert.throws(()=>validateFieldRound({...edited,holes:edited.holes.map((h,i)=>i? h:{...h,strokes:0})},'member-a'));});
test('new field rounds use stable shared IDs while legacy encrypted IDs remain readable',()=>{const{newFieldRound,validateFieldRound}=model();const base={memberId:'member-a',publicId:'2XS4FGGP',courseId:'77',courseName:'Stony Ford Golf Course',teeId:'44',teeName:'Blue',pars:Array(18).fill(4)};const current=newFieldRound({id:'round-2XS4FGGP-1795190000000-abc12345',...base});assert.equal(validateFieldRound(current,'member-a').publicId,'2XS4FGGP');const legacy=newFieldRound({id:'phone:1795190000000:abc12345',...base});assert.equal(validateFieldRound(legacy,'member-a').id,'phone:1795190000000:abc12345');});

test('manual rounds support 9 and 18 holes without inventing course facts and complete locally',()=>{const{newManualFieldRound,replaceFieldHole,completeLocalFieldRound,fieldRoundTotals,fieldRoundHoleCount,validateFieldRound}=model();for(const count of [9,18]){let round=newManualFieldRound('member-a',count,'2026-11-24T12:00:00.000Z','manual123');assert.equal(round.publicId,undefined);assert.equal(round.courseName,'Manual round · course unverified');assert.ok(round.pars.every(par=>par===null));assert.ok(round.holes.every(hole=>hole.par===null));assert.equal(fieldRoundHoleCount(round),count);assert.throws(()=>completeLocalFieldRound(round),/All selected holes/);for(let i=0;i<count;i++)round=replaceFieldHole(round,i,{strokes:4,putts:2});assert.deepEqual(fieldRoundTotals(round),{played:count,strokes:count*4,putts:count*2,relativeToPar:null});const complete=completeLocalFieldRound(round,'2026-11-24T14:00:00.000Z');assert.ok(complete.completedAt);assert.equal(complete.sync,'offline');assert.equal(validateFieldRound(complete,'member-a').completedAt,'2026-11-24T14:00:00.000Z');assert.throws(()=>validateFieldRound(complete,'member-b'),/Invalid saved round/);assert.throws(()=>replaceFieldHole(round,count,{strokes:3}),/Invalid hole/);}});

test('manual round facts remain unverified and cannot enter the STRACKA cloud event adapter',()=>{const{newManualFieldRound,replaceFieldHole}=model(),sync=programVisualSource().load('soulgolf/roundSync.ts'),round=replaceFieldHole(newManualFieldRound('member-a',9,'2026-11-24T12:00:00.000Z','manual456'),0,{strokes:5,putts:2});assert.equal(sync.makePhoneRoundEvent(round,1,'score',1795521600000,2),null);assert.equal(round.publicId,undefined);});

test('manual phone scorecard offers 9 or 18 holes and explains that scores are stored on the device',()=>{
 const source=fs.readFileSync(new URL('../soulgolf/PhoneFieldScoring.tsx',import.meta.url),'utf8');
 assert.match(source,/title="Start Manual 9-Hole Round"[^\n]*startManual\(9\)/);
 assert.match(source,/title="Start Manual 18-Hole Round"[^\n]*startManual\(18\)/);
 assert.match(source,/Par and yardages stay blank\. Scores are encrypted on this device under your account\./);
 assert.match(source,/completeLocalFieldRound/);
});
test('iPhone manual score persistence does not depend on a paired or reachable Watch',()=>{const source=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8'),read=source.slice(source.indexOf('func readPhoneFieldRounds'),source.indexOf('func writePhoneFieldRounds')),write=source.slice(source.indexOf('func writePhoneFieldRounds'),source.indexOf('func readGolfRoundEvents'));assert.match(read,/phoneRoundVault\(memberScope: memberScope/);assert.match(write,/phoneRoundVault\(memberScope: memberScope/);assert.doesNotMatch(read+write,/WCSession|isReachable|isPaired|WatchConnectivity/);});

test('a provider scorecard round keeps par and tee yardage through local saves and scoring',()=>{
 const {newLocalCourseRound,replaceFieldHole,validateFieldRound,fieldRoundTotals}=model();
 const card={courseId:'blue-hill',courseName:'Blue Hill Lakeside/Pines',teeName:'White',
  holes:Array.from({length:18},(_,index)=>({number:index+1,par:index===0?3:4,yards:index===0?161:350}))};
 const round=newLocalCourseRound('member-a',card,18);
 const edited=replaceFieldHole(round,0,{strokes:4,putts:2});
 const saved=validateFieldRound(JSON.parse(JSON.stringify(edited)),'member-a');
 assert.equal(saved.holes[0].yards,161);
 assert.equal(saved.holes[0].par,3);
 assert.equal(fieldRoundTotals(saved).relativeToPar,1);
 assert.equal(saved.publicId,undefined);
 assert.throws(()=>newLocalCourseRound('member-a',{...card,holes:card.holes.slice(0,9)},18),/complete scorecard/);
});

test('Blue Hill Lakeside/Pines maps round holes 1 and 10 to distinct reviewed tee areas',()=>{
 const {scorecardRoundCourseId,reviewedRoundAerial}=programVisualSource().load('soulgolf/satellite/reviewedRoundAerials.ts');
 const course={key:'directory-result',name:'Lakeside Pines At Blue Hill Golf Course',city:'Pearl River',state:'NY'};
 const id=scorecardRoundCourseId(course);
 assert.equal(reviewedRoundAerial(id,1).label,'Lakeside 1');
 assert.equal(reviewedRoundAerial(id,10).label,'Pines 1');
 assert.notDeepEqual(reviewedRoundAerial(id,1).tee,reviewedRoundAerial(id,10).tee);
 for(const hole of [1,10]){
  const {tee,green,bounds:[sw,ne]}=reviewedRoundAerial(id,hole);
  for(const point of [tee,green]){
   assert.ok(point.latitude>sw.latitude&&point.latitude<ne.latitude);
   assert.ok(point.longitude>sw.longitude&&point.longitude<ne.longitude);
  }
 }
 assert.equal(reviewedRoundAerial(id,9),null);
 assert.equal(reviewedRoundAerial(scorecardRoundCourseId({...course,city:'Canton',state:'MA'}),1),null);
 assert.equal(reviewedRoundAerial(scorecardRoundCourseId({...course,name:'Woodland Lakeside At Blue Hill Golf Course'}),10),null);
});

test('phone lock keeps the manual Watch round visible and explicit exit still clears it', () => {
  const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const phone = read('../soulgolf/PhoneFieldScoring.tsx');
  const native = read('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const watch = read('../../watchos/SoulWalkWatchConnectivity.swift');

  const visibility = phone.match(/const visibility=AppState.addEventListener\('change',state=>\{([^}]+)\}\);/);
  assert.ok(visibility);
  assert.match(visibility[1], /if\(state==='active'\)publish\(\)/);
  assert.doesNotMatch(visibility[1], /clear/);
  assert.match(phone, /setManualGolfCard\?\.\(\{clear:true,token\}\)/);
  assert.match(phone, /if\(!ended&&AppState\.currentState!=='active'&&currentMember\(\)===memberId\)return;/);
  const manualView = read('../../watchos/SoulGolfVerifiedRoundScreen.swift');
  assert.match(manualView, /SoulGolfRoundPages\(gps:holePage\(mapHeight:mapHeight\)/);
  assert.match(manualView, /private func holePage\(mapHeight: CGFloat\) -> some View \{\s*ScrollView/);
  assert.match(manualView, /SoulGolfWatchHoleImageView\(model: image\)\s+\.frame\(maxWidth: mapHeight \* image\.aspectRatio\)/);
  assert.match(manualView, /}\s*\.id\(card\.token\)/);
  assert.match(manualView, /while !Task\.isCancelled && Date\(\) < card\.displayExpiresAt \{\s*onRefresh\(\)/);
  assert.match(manualView, /SoulGolfWatchDistancePanel\(readings: reading\.values, source: reading\.source\)/);
  assert.doesNotMatch(watch, /clearStaleIfInactive/);
  assert.match(native, /session.transferUserInfo\(clear\)/);
  assert.match(watch, /Task\.sleep\(for:\.seconds\(max\(0,displayExpiresAt\.timeIntervalSinceNow\)\)\)/);
  assert.doesNotMatch(watch, /withoutPreview\(\)/);
  assert.match(watch, /userInfo\["type"\] as\? String == "soulgolf-manual-clear-v1"/);
});

test('manual Watch delivery reports the receiver acknowledgement instead of reachability alone',()=>{
 const phone=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const watch=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 const ui=fs.readFileSync(new URL('../soulgolf/PhoneFieldScoring.tsx',import.meta.url),'utf8');
 assert.match(phone,/response\["accepted"\] as\? Bool == true \? "received" : "reachable"/);
 assert.match(watch,/let accepted = self\.installManualGolfCard\(message\)\s+replyHandler\(\["accepted": accepted, "roundReady": accepted && self\.manualGolfOfflineReady\]\)/);
 assert.match(ui,/delivery==='received'\?'Round received on Apple Watch'/);
 assert.match(ui,/plausibleMapReference\(aerial\.tee,aerial\.green,hole\.yards\)/);
});

test('a round with verified hole geometry keeps the layout identity and saves scores without a tee card',()=>{
 const {newUnmappedCourseRound,replaceFieldHole,validateFieldRound,fieldRoundTotals}=model();
 const layoutKey='directory:example-east';
 const round=newUnmappedCourseRound('member-a',9,'Example East',layoutKey);
 const saved=validateFieldRound(JSON.parse(JSON.stringify(replaceFieldHole(round,0,{strokes:5,putts:2}))), 'member-a');
 assert.equal(saved.courseId,layoutKey);
 assert.equal(saved.teeId,'not-selected');
 assert.equal(saved.publicId,undefined);
 assert.ok(saved.holes.every(hole=>hole.par===null&&hole.yards===undefined));
 assert.deepEqual(fieldRoundTotals(saved),{played:1,strokes:5,putts:2,relativeToPar:null});
 assert.equal(newUnmappedCourseRound('member-a',9,'Example').courseId,'manual-entry');
});
