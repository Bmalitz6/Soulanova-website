import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import ts from 'typescript';import {createRequire} from 'node:module';
import {mountedGolfHarness,cards,clickCard} from './support/golfMountedHost.mjs';
const require=createRequire(import.meta.url),base=path.resolve('soulgolf/memberCourses'),cache=new Map();
function load(name){const file=path.resolve(base,name);if(cache.has(file))return cache.get(file);const m={exports:{}};cache.set(file,m.exports);new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(v=>v.startsWith('.')?load(path.relative(base,path.resolve(path.dirname(file),/\.(ts|mjs)$/.test(v)?v:v+'.ts'))):require(v),m,m.exports);return m.exports;}
const {createMemberCourseFlow}=load('flow.ts');
// Entirely local fixtures. Real course names exercise selection; no provider data or geometry is claimed.
const courses=[{key:'fixture-otterkill',name:'The Country Club at Otterkill',city:'Campbell Hall',state:'NY',source:'course-api'},{key:'fixture-stony',name:'Stony Ford Golf Course',city:'Campbell Hall',state:'NY',source:'course-api'}];
function setup(){let member='FIXTURE-A',fg=true,gps=0,search=0,receives=0,cleared=0,disposed=0,verify=0;const maps=[];const gateway={readiness:async c=>({ready:true,reason:'',ticket:'LOCAL-ONLY-'+c.key}),receive:async c=>{receives++;let alive=true,hole=1;const map={classification:'LOCAL_TEST_FIXTURE',courseName:c.name,session:{read:()=>alive?{fixture:true}:null},holes:()=>alive?Array.from({length:18},(_,i)=>i+1):[],selectHole:n=>{hole=n;return alive&&n>=1&&n<=18;},get hole(){return hole;},clear:()=>{alive=false;},dispose:()=>{alive=false;disposed++;}};maps.push(map);return map;},clear:()=>{cleared++;},dispose:()=>{}};
const flow=createMemberCourseFlow({member:'FIXTURE-A',currentMember:()=>member,verify:async()=>{verify++;if(member!=='FIXTURE-A')throw Error('member changed');},foreground:()=>fg,nearby:async()=>{gps++;return{latitude:10,longitude:10};},provider:{searchNearby:async()=>{search++;return{courses,note:'LOCAL TEST FIXTURE'};},search:async()=>{search++;return{courses,note:'LOCAL TEST FIXTURE'};}},geometry:gateway});return{flow,gateway,maps,counts:()=>({gps,search,receives,cleared,disposed,verify}),switchAccount:()=>{member='FIXTURE-B';},background:()=>{fg=false;},activate:()=>{fg=true;}};}
test('normal UI functional sequence: GPS once -> Otterkill18 -> results retained -> StonyFord18 with one receipt per course',async()=>{const f=setup();try{assert.equal(f.counts().gps,0);assert.ok(await f.flow.searchNearby());assert.equal(f.counts().gps,1);const results=f.flow.getSnapshot().results;assert.ok(await f.flow.open(results[0]));for(let n=1;n<=18;n++)assert.ok(f.flow.getSnapshot().map.selectHole(n));assert.equal(f.counts().receives,1);f.flow.back();assert.equal(f.flow.getSnapshot().results,results);assert.ok(await f.flow.open(results[1]));assert.equal(f.maps[0].session.read(),null);for(let n=1;n<=18;n++)assert.ok(f.flow.getSnapshot().map.selectHole(n));assert.equal(f.counts().receives,2);assert.equal(f.counts().gps,1);assert.equal(f.counts().search,1);}finally{f.flow.dispose();}});
test('course preview reports the newly attached map rather than stale pre-transition state',async()=>{const events=[],course=courses[1],map={session:{read:()=>({course:true})},holes:()=>Array.from({length:18},(_,i)=>i+1),selectHole:()=>true,clear(){},dispose(){},classification:'STRACKA_INTERNAL',courseName:course.name};const flow=createMemberCourseFlow({member:'A',currentMember:()=> 'A',verify:async()=>{},foreground:()=>true,nearby:async()=>({latitude:41.4,longitude:-74.2}),provider:{id:'LOCAL',searchNearby:async()=>({courses:[course],note:''}),search:async()=>({courses:[course],note:''})},geometry:{customerReceive:true,readiness:async()=>({ready:true,reason:'',ticket:'verified-cache'}),receive:async()=>map,clear(){},dispose(){}},onDiagnostic:(stage,code)=>events.push({stage,code})});try{await flow.searchNearby();assert.equal(await flow.preview(course),true);assert.equal(flow.getSnapshot().map,map);assert.deepEqual(events.at(-1),{stage:'course_selection_completed',code:'verified_course_map_opened'});}finally{flow.dispose();}});
test('public nearby discovery performs one member verification and rejects results if foreground is lost',async()=>{let member='A',fg=true,verified=0,resolveSearch;const flow=createMemberCourseFlow({member,currentMember:()=>member,verify:async()=>{verified++;},foreground:()=>fg,nearby:async()=>({latitude:40,longitude:-74}),provider:{id:'LOCAL',directory:()=>({courses:[],note:''}),search:async()=>({courses:[],note:''}),searchNearby:()=>new Promise(resolve=>{resolveSearch=resolve;})},geometry:{clear(){},dispose(){},readiness:async()=>({ready:false,reason:''}),receive:async()=>assert.fail('Public discovery never authorizes geometry')}});try{const pending=flow.searchNearby();await new Promise(resolve=>setImmediate(resolve));assert.equal(verified,1,'public listing search verifies once before dispatch');fg=false;resolveSearch({courses,note:'late public response'});assert.equal(await pending,false);assert.equal(flow.getSnapshot().results.length,0,'late results are discarded after foreground loss');assert.equal(flow.performance().outcome,'cancelled');}finally{flow.dispose();}});
test('same current course reopens from RAM; double tap cannot issue a second receive',async()=>{const f=setup();try{await f.flow.searchNearby();const one=f.flow.open(courses[0]),two=f.flow.open(courses[0]);assert.ok(await one);assert.equal(await two,false);f.flow.back();assert.ok(await f.flow.open(courses[0]));assert.equal(f.counts().receives,1);}finally{f.flow.dispose();}});
test('failed or expired one-time course is never retried automatically and exposes member-safe recovery copy',async()=>{const f=setup();let count=0;f.gateway.receive=async()=>{count++;throw Error('LOCAL simulated transport failure');};try{await f.flow.searchNearby();assert.equal(await f.flow.open(courses[0]),false);assert.match(f.flow.getSnapshot().message,/(saved scores are unchanged|scores are safe)/i);assert.doesNotMatch(f.flow.getSnapshot().message,/LOCAL|permission|ticket|download/i);assert.equal(await f.flow.open(courses[0]),false);assert.equal(count,1);assert.match(f.flow.getSnapshot().message,/(saved scores are unchanged|scores are safe)/i);}finally{f.flow.dispose();}});
test('unverified course/readiness and denied location fail honestly without course dispatch',async()=>{const f=setup();f.gateway.readiness=async()=>({ready:false,reason:'Verified geometry unavailable'});try{await f.flow.searchNearby();assert.equal(await f.flow.open(courses[0]),false);assert.equal(f.counts().receives,0);assert.equal(await f.flow.open({...courses[0],key:'not-a-result'}),false);assert.match(f.flow.getSnapshot().message,/unavailable/);}finally{f.flow.dispose();}});
test('account switch cannot expose old results or publish a late map',async()=>{const f=setup();let done;f.gateway.receive=()=>new Promise(resolve=>{done=resolve;});try{await f.flow.searchNearby();const pending=f.flow.open(courses[0]);await new Promise(resolve=>setImmediate(resolve));f.switchAccount();assert.deepEqual(f.flow.getSnapshot().results,[]);let disposed=false;done({session:{read:()=>({fixture:true})},holes:()=>Array.from({length:18},(_,i)=>i+1),dispose:()=>{disposed=true;},clear:()=>{}});assert.equal(await pending,false);assert.ok(disposed);assert.equal(f.flow.getSnapshot().map,null);}finally{f.flow.dispose();}});
test('background/logout clearing preserves no course map; city/ZIP uses no device GPS',async()=>{const f=setup();try{f.flow.edit({location:'10916',radiusMiles:10});await f.flow.searchPlace();assert.equal(f.counts().gps,0);await f.flow.open(courses[0]);f.background();f.flow.background();assert.equal(f.flow.getSnapshot().map,null);f.activate();f.flow.invalidate();assert.deepEqual(f.flow.getSnapshot().results,[]);}finally{f.flow.dispose();}});
test('normal navigation is mounted, six premium tiles and Tee Times kept, no Development route required',()=>{const host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8'),nav=fs.readFileSync('soulgolf/SoulGolfBetaNavigator.tsx','utf8'),club=fs.readFileSync('soulgolf/SoulGolfClubhouse.tsx','utf8'),screen=fs.readFileSync('soulgolf/memberCourses/MemberCoursesScreen.tsx','utf8'),nearby=fs.readFileSync('soulgolf/nearbyNative.ts','utf8');assert.match(host,/NearbyCourses:.*MemberCoursesScreen/);assert.match(club,/onNewRound=.*choose\('courses'\)/);assert.match(nav,/state\.view==='nearby'\|\|state\.view==='courses'/);assert.match(nav,/renderers\.NearbyCourses\(\)/);assert.match(host,/TeeTimes:.*TeeTimesScreen/);assert.match(host,/createNativeNearbyLocation\(host\.verifyMember,[^\n]*,true\)/,'course flow verifies the member once before public discovery');assert.match(nearby,/memberFlowAlreadyVerified\?async\(\)=>\{\}:verify/);assert.doesNotMatch(screen,/Terminal|pairing code|Development tools/);assert.match(screen,/CourseExperience/);});

test('the mounted member host opens Favorites and Nearby through the Clubhouse',async()=>{
 const h=mountedGolfHarness({restoredScreens:true,watchTransport:true});
 let host;
 try{
  await h.app.flush();
  clickCard(cards(h.app.tree)[0]);
  await h.app.flush();
  host=h.renderer(h.hostComponent(),{...h.app.tree.props,memberId:'11111111-1111-4111-8111-111111111111',
   currentMemberId:()=> '11111111-1111-4111-8111-111111111111',onBack:()=>{}});
  await host.flush();

  const navigator=()=>host.tree.props.children.props;
  assert.equal(navigator().controller.getSnapshot().view,'home');
  const clubhouse=()=>navigator().renderers.Clubhouse({
   enabled:true,onChoose:section=>navigator().controller.open(section),
  });
  clubhouse().props.onFavorites();
  await host.flush();
  assert.equal(navigator().controller.getSnapshot().view,'courses');
  const favorites=navigator().renderers.NearbyCourses();
  assert.equal(favorites.type.name,'MemberCoursesScreen');
  assert.equal(favorites.props.startOnFavorites,true);
  assert.equal(favorites.props.flow.getSnapshot().view,'results');
  assert.equal(h.calls.nativeGPS,0);

  await navigator().controller.open('home');
  await host.flush();
  await clubhouse().props.onChoose('nearby');
  await host.flush();
  assert.equal(navigator().controller.getSnapshot().view,'nearby');
  const nearby=navigator().renderers.NearbyCourses();
  assert.equal(nearby.type,favorites.type);
  assert.equal(nearby.props.flow,favorites.props.flow);
  assert.equal(nearby.props.startOnFavorites,false);
 }finally{
  host?.dispose();
  h.app.dispose();
 }
});
test('native discovery preserves provider publicId, never invents distance or name-to-ID mapping, and rejects nonzero-priced responses',async()=>{
 const {createNativeMemberDiscovery}=load('discovery.ts');let queries=[],zipCalls=0;const host={memberId:'LOCAL-A',currentMember:()=> 'LOCAL-A',ownerAllowed:()=>true,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=> 'LOCAL-TEST-NOT-CREDENTIAL'};
 let credits=0;const provider=createNativeMemberDiscovery({gpsCourseDiscover:async c=>{queries.push(c.query);return{schemaVersion:'soulgolf.course-discovery.v1',credits,identitySource:'STRACKA-free-discovery',courses:[{publicId:'2FYFPX7Z',name:'LOCAL TEST Otterkill'}]};}},host,{lookup:async()=>{zipCalls++;return{location:{latitude:10,longitude:10}};}});
 const filters={location:'10916',courseName:'',radiusMiles:25};const result=await provider.search(filters);assert.equal(zipCalls,1);assert.deepEqual(queries[0],{gpsCoordinate:{latitude:10,longitude:10}});assert.equal(result.courses[0].course.id,'2FYFPX7Z');assert.equal(result.courses[0].distanceMiles,undefined);assert.match(result.note,/radius filtering are unavailable/);credits=1;await assert.rejects(provider.searchNearby({...filters,location:''},{latitude:10,longitude:10}),/no-cost/);assert.equal(queries.length,2);
});

test('consumed allowance permits read-only readiness recheck but never repeats a receive',async()=>{const f=setup();let checks=0;f.gateway.readiness=async()=>{checks++;return{ready:false,requestUsed:true,reason:'Server allowance already used; no download made.'};};try{await f.flow.searchNearby();assert.equal(await f.flow.open(courses[0]),false);assert.equal(await f.flow.open(courses[0]),false);assert.equal(checks,2);assert.equal(f.counts().receives,0);assert.match(f.flow.getSnapshot().courseOutcomes[courses[0].key],/round and saved scores are unchanged/i);}finally{f.flow.dispose();}});

test('satellite preview reuses selected course RAM without readiness/receive calls and isolates course changes',async()=>{const f=setup();try{await f.flow.searchNearby();assert.ok(await f.flow.preview(courses[0]));assert.equal(f.flow.getSnapshot().view,'satellite');assert.equal(f.counts().receives,0);await f.flow.open(courses[0]);const map=f.flow.getSnapshot().map;f.flow.back();assert.ok(await f.flow.preview(courses[0]));assert.equal(f.flow.getSnapshot().map,map);assert.equal(f.counts().receives,1);f.flow.back();await f.flow.preview(courses[1]);assert.equal(f.flow.getSnapshot().map,null);assert.equal(map.session.read(),null);assert.equal(f.counts().receives,1);}finally{f.flow.dispose();}});

test('selecting the current course resets to Hole 1 without another course response',async()=>{const f=setup();try{await f.flow.searchNearby();await f.flow.open(courses[0]);const map=f.flow.getSnapshot().map;assert.ok(map.selectHole(18));assert.equal(map.hole,18);f.flow.back();assert.ok(await f.flow.preview(courses[0]));assert.equal(f.flow.getSnapshot().map,map);assert.equal(map.hole,1);assert.equal(f.counts().receives,1);f.flow.back();await f.flow.preview(courses[1]);assert.equal(f.counts().receives,1);}finally{f.flow.dispose();}});

test('a past course outcome cannot suppress a new verified authorization; each ticket still dispatches at most once',async()=>{const f=setup();let ticket='OLD-AUTHORIZATION',checks=0;f.gateway.customerReceive=true;f.gateway.readiness=async()=>{checks++;return{ready:true,reason:'',ticket};};try{await f.flow.searchNearby();await f.flow.preview(courses[0]);assert.equal(f.counts().receives,1);f.flow.background();await f.flow.preview(courses[0]);assert.equal(f.counts().receives,1);ticket='NEW-AUTHORIZATION';await f.flow.preview(courses[0]);assert.equal(f.counts().receives,2);assert.ok(checks>=3);f.flow.background();await f.flow.preview(courses[0]);assert.equal(f.counts().receives,2);}finally{f.flow.dispose();}});

test('provider search failure is not empty success, recovery clears error without touching course downloads',async()=>{let fail=true,receives=0;const flow=createMemberCourseFlow({member:'A',currentMember:()=> 'A',foreground:()=>true,verify:async()=>{},nearby:async()=>({latitude:40,longitude:-74}),provider:{id:'LOCAL',search:async()=>({courses:[],note:''}),searchNearby:async()=>{if(fail)throw Error('OpenGolfAPI HTTP500');return{courses:[],note:''};},directory:()=>({courses:[],note:''})},geometry:{clear(){},dispose(){},readiness:async()=>({ready:false,reason:''}),receive:async()=>{receives++;assert.fail('No dispatch');}}});try{await flow.searchNearby();assert.match(flow.getSnapshot().searchError,/HTTP500/);assert.equal(receives,0);fail=false;await flow.searchNearby();assert.equal(flow.getSnapshot().searchError,'');assert.equal(flow.getSnapshot().searched,true);}finally{flow.dispose();}});
test('automatic nearby coalesces overlapping mount checks and never requests location if denied or account changed',async()=>{for(const granted of [true,false]){let checks=0,positions=0,queries=0,member='A';const flow=createMemberCourseFlow({member:'A',currentMember:()=>member,foreground:()=>true,verify:async()=>{},nearbyPermitted:async()=>{checks++;return granted;},nearby:async()=>{positions++;return{latitude:40,longitude:-74};},provider:{id:'LOCAL',search:async()=>({courses:[],note:''}),directory:()=>({courses:[],note:''}),searchNearby:async()=>{queries++;return{courses:[],note:''};}},geometry:{clear(){},dispose(){},readiness:async()=>({ready:false,reason:''}),receive:async()=>{assert.fail('No STRACKA dispatch');}}});try{await Promise.all([flow.searchNearbyIfPermitted(),flow.searchNearbyIfPermitted()]);assert.equal(checks,1);assert.equal(positions,granted?1:0);assert.equal(queries,granted?1:0);member='B';await flow.searchNearbyIfPermitted();assert.equal(checks,1);}finally{flow.dispose();}}});
test('radius and NearMe refresh preserve valid selected course RAM without an additional geometry request',async()=>{const f=setup();try{await f.flow.searchNearby();await f.flow.open(courses[0]);const map=f.flow.getSnapshot().map;f.flow.back();f.flow.edit({courseName:'Old browse filter'});await f.flow.refreshNearby(10);assert.equal(f.flow.getSnapshot().filters.radiusMiles,10);assert.equal(f.flow.getSnapshot().filters.courseName,'');assert.equal(f.flow.getSnapshot().map,map);assert.ok(map.session.read());assert.equal(f.counts().receives,1);await f.flow.refreshNearby();assert.equal(f.flow.getSnapshot().map,map);assert.equal(f.counts().receives,1);}finally{f.flow.dispose();}});
test('rapid radius changes cancel stale discovery and only latest results win',async()=>{const pending=[],calls=[];const flow=createMemberCourseFlow({member:'A',currentMember:()=> 'A',foreground:()=>true,verify:async()=>{},nearby:async()=>({latitude:40,longitude:-74}),provider:{id:'LOCAL',directory:()=>({courses:[],note:''}),search:async()=>({courses:[],note:''}),searchNearby:(filters,_origin,signal)=>{calls.push({radius:filters.radiusMiles,signal});return new Promise(resolve=>pending.push(resolve));}},geometry:{clear(){},dispose(){},readiness:async()=>({ready:false,reason:''}),receive:async()=>assert.fail('No course data request')}});try{const old=flow.refreshNearby(5);await new Promise(r=>setImmediate(r));const latest=flow.refreshNearby(50);await new Promise(r=>setImmediate(r));assert.equal(calls[0].signal.aborted,true);assert.equal(calls[1].radius,50);pending[1]({courses:[courses[1]],note:'LATEST'});await latest;pending[0]({courses:[courses[0]],note:'OLD'});await old;assert.equal(flow.getSnapshot().results[0].key,courses[1].key);assert.equal(flow.getSnapshot().busy,false);}finally{flow.dispose();}});
test('radius refresh waits for cancelled one-shot GPS lease release before obtaining another fix',async()=>{let active=false,positions=0,releaseFirst,queries=0;const flow=createMemberCourseFlow({member:'A',currentMember:()=> 'A',foreground:()=>true,verify:async()=>{},nearby:async()=>{assert.equal(active,false,'No overlapping GPS lease');active=true;positions++;try{if(positions===1)await new Promise(r=>releaseFirst=r);return{latitude:40,longitude:-74};}finally{active=false;}},provider:{id:'LOCAL',directory:()=>({courses:[],note:''}),search:async()=>({courses:[],note:''}),searchNearby:async()=>{queries++;return{courses:[],note:''};}},geometry:{clear(){},dispose(){},readiness:async()=>({ready:false,reason:''}),receive:async()=>assert.fail('No geometry request')}});try{const old=flow.refreshNearby(5);await new Promise(r=>setImmediate(r));const latest=flow.refreshNearby(50);await new Promise(r=>setImmediate(r));assert.equal(positions,1);releaseFirst();await Promise.all([old,latest]);assert.equal(positions,2);assert.equal(queries,1);assert.equal(flow.getSnapshot().searchError,'');}finally{flow.dispose();}});

test('public discovery caches a recent fix/results only in member RAM with bounded expiry and sanitized stage timings',async()=>{let now=100000,positions=0,queries=0;const timings=[];const flow=createMemberCourseFlow({member:'LOCAL-A',currentMember:()=> 'LOCAL-A',verify:async()=>{},foreground:()=>true,now:()=>now,discoveryCacheMs:120000,onPerformance:v=>timings.push(v),nearby:async(_signal,timing)=>{positions++;now+=10;timing('fixAgeMs',1000);timing('positionMs',10);return{latitude:1,longitude:2};},provider:{id:'course-discovery-official-links',directory:()=>({courses:[],note:''}),search:async()=>({courses:[],note:''}),searchNearby:async()=>{queries++;now+=20;return{courses,note:''};}},geometry:{clear(){},dispose(){},readiness:async()=>assert.fail('No course calls'),receive:async()=>assert.fail('No course calls')}});try{await Promise.all([flow.refreshNearby(),flow.refreshNearby()]);assert.equal(positions,1);assert.equal(queries,1);flow.resultsCommitted(flow.getSnapshot().resultRevision);assert.equal(timings[0].providerMs,20);assert.equal(timings[0].positionMs,10);assert.equal(timings[0].listCommitMs,30);assert.doesNotMatch(JSON.stringify(timings),/latitude|longitude|LOCAL-A|Otterkill|token/);await flow.refreshNearby();assert.equal(positions,1);assert.equal(queries,1);assert.equal(flow.performance().resultsCacheHit,true);await flow.refreshNearby(50);assert.equal(positions,1);assert.equal(queries,2);now+=120001;await flow.refreshNearby(50);assert.equal(positions,2);assert.equal(queries,3);flow.background();await flow.refreshNearby(50);assert.equal(positions,3);assert.equal(queries,4);}finally{flow.dispose();}});
test('licensed provider discovery never reuses cached course results or origin across searches',async()=>{let queries=0,positions=0;const flow=createMemberCourseFlow({member:'A',currentMember:()=> 'A',verify:async()=>{},foreground:()=>true,discoveryCacheMs:120000,nearby:async(_s,t)=>{positions++;t('fixAgeMs',1);return{latitude:1,longitude:2};},provider:{id:'STRACKA-free-discovery',directory:()=>({courses:[],note:''}),search:async()=>({courses:[],note:''}),searchNearby:async()=>{queries++;return{courses:[],note:''};}},geometry:{clear(){},dispose(){}}});try{await flow.refreshNearby();await flow.refreshNearby();assert.equal(queries,2);assert.equal(positions,2);}finally{flow.dispose();}});

test('a directory preview stays open during signed discovery cooldown',async()=>{
 const f=setup();
 f.gateway.customerReceive=true;
 f.gateway.readiness=async()=>({ready:false,reason:'Course search is rate limited.',retryAfterSeconds:12});
 try{
  await f.flow.searchNearby();
  await f.flow.preview(courses[0]);
  const state=f.flow.getSnapshot();
  assert.equal(state.view,'satellite');
  assert.equal(state.selected,courses[0]);
  assert.equal(state.busy,false);
  assert.equal(state.results.length,courses.length);
  assert.equal(state.searchError,'');
  assert.equal(state.message,'Course search is rate limited. Try again in 12 seconds.');
  assert.equal(f.counts().receives,0);
 }finally{f.flow.dispose();}
});

test('opening a saved favorite skips directory search and requires a current member',async()=>{
 const {favoriteCourse}=load('favoriteCourses.ts');
 const f=setup();
 try{
  f.gateway.customerReceive=true;
  const saved=favoriteCourse(courses[0],'TEST-PUBLIC-ID');
  assert.equal(await f.flow.previewFavorite(saved),true);
  assert.equal(f.flow.getSnapshot().selected.name,courses[0].name);
  assert.equal(f.flow.getSnapshot().selected.course.id,'TEST-PUBLIC-ID');
  assert.equal(f.flow.getSnapshot().results.length,0);
  assert.equal(f.counts().search,0);
  assert.equal(f.counts().gps,0);
  assert.equal(f.counts().receives,1);
  f.switchAccount();
  assert.equal(await f.flow.previewFavorite(saved),false);
 }finally{f.flow.dispose();}
});

test('favorites cap at 20, allow removal and round-trip only public course metadata',()=>{
 const {favoriteCourse,readFavoriteCourses,toggleFavoriteCourse}=load('favoriteCourses.ts');
 const make=i=>favoriteCourse({...courses[0],key:'fixture-'+i,course:{memberCourseDiscovery:{receipt:'never persist'}}});
 const saved=Array.from({length:20},(_,i)=>make(i));
 const raw=JSON.stringify(saved);
 assert.doesNotMatch(raw,/receipt|never persist/);
 const loaded=readFavoriteCourses(raw);
 assert.equal(loaded.length,20);
 assert.equal(toggleFavoriteCourse(loaded,make(20)),null);
 const removed=toggleFavoriteCourse(loaded,make(5));
 assert.equal(removed.length,19);
 assert.equal(toggleFavoriteCourse(removed,make(20)).at(-1).key,'fixture-20');
 assert.equal(readFavoriteCourses(JSON.stringify([make(0),make(0),...saved])).length,20);
});
