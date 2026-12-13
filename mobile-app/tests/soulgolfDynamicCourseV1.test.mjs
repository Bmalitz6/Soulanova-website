import test from 'node:test';import assert from 'node:assert/strict';import path from 'node:path';import ts from 'typescript';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),cache=new Map(),storage=new Map();
function load(file){file=path.resolve(file);if(file.endsWith('.json'))return require(file);if(cache.has(file))return cache.get(file);const mod={exports:{}};cache.set(file,mod.exports);new Function('require','module','exports',ts.transpileModule(require('node:fs').readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),/\.(ts|mjs|json)$/.test(name)?name:name+'.ts')):name==='@react-native-async-storage/async-storage'?{__esModule:true,default:{getItem:async k=>storage.get(k)??null,setItem:async(k,v)=>storage.set(k,v),removeItem:async k=>storage.delete(k)}}:require(name),mod,mod.exports);return mod.exports;}
const now=1_800_000_000_000,receipt=(candidates)=>({schemaVersion:'soulgolf.member-course-discovery.v2',candidates,suggestedPublicId:null,discoveryReceipt:{algorithm:'ECDSA-SHA256',payloadBase64:'cGF5bG9hZA==',signatureBase64:'c2lnbmF0dXJl'},expiresAt:now+240_000,providerCredits:0,providerRequests:1,paidRequestsAuthorized:0});
function body(publicId,name,offset){const holes=Array.from({length:18},(_,index)=>({holeId:offset+index+1,holeNumber:index+1,par:index%3===0?5:4,yardage:300+index*8}));return{publicId,name,holes,courses:[{courseId:offset+1000,name,tees:[{teeId:offset+2000,teeName:'Member Choice',holes:structuredClone(holes)}]}],gpsItems:[]};}
function candidateCourse(c,search){return{key:`stracka:${c.publicId}`,name:c.name,city:c.city??'',state:c.regionCode??'',countryCode:c.countryCode??'CA',source:'course-api',course:{id:c.publicId,name:c.name,city:c.city??'',state:c.regionCode??'',countryCode:c.countryCode??'CA',postalCode:c.postalCode??undefined,holes:[],tees:[],source:'STRACKA-free-discovery',demo:false,memberCourseDiscovery:search}};}

test('ordinary Browse search merges signed STRACKA results, dedupes exact cross-provider identities and preserves verified distance',async()=>{
 const {createMemberDiscoveryProvider}=load('soulgolf/memberCourses/memberDiscoveryProvider.ts'),{parseMemberCourseDiscovery,canonicalDiscoveryQuery,discoverMemberCourse}=load('soulgolf/completeCourse/memberCourseDiscovery.ts');let seenQuery,memberChecks=0;
 const candidates=[{publicId:'COURSE-ALPHA-91',name:'Cedar Ridge Golf',city:'Kingston',regionCode:'ON',countryCode:'CA'},{publicId:'COURSE-BETA-27',name:'Pine Valley Club',city:'Ottawa',regionCode:'ON',countryCode:'CA'}],search=receipt(candidates);parseMemberCourseDiscovery(search,now);
 const base={id:'base-directory',directory:()=>({courses:[],note:''}),search:async()=>({availability:'live',note:'mapped search',courses:[{key:'mapped:1',name:'Cedar Ridge Golf',city:'Kingston',state:'ON',countryCode:'CA',distanceMiles:2.4,source:'course-api',course:{id:'mapped-one',name:'Cedar Ridge Golf',city:'Kingston',state:'ON',countryCode:'CA',holes:[],tees:[],source:'OpenGolfAPI',demo:false}}]}),searchNearby:async()=>({courses:[],note:''})};
 const fetcher=async(url,init)=>{seenQuery=JSON.parse(init.body);return new Response(JSON.stringify(search),{status:200,headers:{'cache-control':'private, no-store','content-type':'application/json'}});};await discoverMemberCourse({origin:'https://gateway.example.test',publishableKey:'sb_publishable_fixture123456',accessToken:'fixture-jwt',query:canonicalDiscoveryQuery({name:'Golf courses',countryCode:'CA'}),fetcher,now:()=>now});seenQuery=undefined;
 const provider=createMemberDiscoveryProvider(base,{memberId:'member-fixture',currentMember:()=> 'member-fixture',verifyMember:async()=>{memberChecks++;},accessToken:async()=> 'fixture-jwt',foreground:()=>true,origin:'https://gateway.example.test',publishableKey:'sb_publishable_fixture123456',now:()=>now,fetcher});
 const result=await provider.search({location:'',countryCode:'CA',courseName:'Golf courses',date:'2026-12-06',golfers:1,timeRange:'any',radiusMiles:25});
 assert.deepEqual(seenQuery,{name:'Golf courses',countryCode:'CA'},JSON.stringify(result));assert.equal(memberChecks,2);assert.equal(result.courses.length,2,'duplicate provider listing is one course; second signed candidate is retained');
 const merged=result.courses.find(row=>row.name==='Cedar Ridge Golf'),uncached=result.courses.find(row=>row.name==='Pine Valley Club');
 assert.equal(merged.distanceMiles,2.4);assert.equal(merged.course.id,'COURSE-ALPHA-91');assert.deepEqual(merged.course.memberCourseDiscovery.discoveryReceipt,search.discoveryReceipt);
 assert.equal(uncached.course.id,'COURSE-BETA-27');assert.equal(uncached.distanceMiles,undefined,'the provider supplied no coordinates, so no location distance is invented');
});

test('two previously uncached unrelated provider courses normalize, tee-bind, cache and retain signed receipts without static identity lists',async()=>{
 const {createCompleteGateway}=load('soulgolf/completeCourse/nativeGateway.ts'),member='123e4567-e89b-42d3-a456-426614174000',candidates=[{publicId:'UNSEEN-COURSE-ALPHA-917',name:'Cedar Ridge Golf',city:'Kingston',regionCode:'ON',countryCode:'CA'},{publicId:'UNSEEN-COURSE-BETA-284',name:"Pine Valley's Club",city:'Ottawa',regionCode:'ON',countryCode:'CA'}],search=receipt(candidates),cached=new Map(),acquired=[];
 const bodies=new Map([[candidates[0].publicId,body(candidates[0].publicId,candidates[0].name,51000)],[candidates[1].publicId,body(candidates[1].publicId,candidates[1].name,61000)]]);
 const bridge={
  memberCourseV2Open:async({memberId,publicId})=>{const row=cached.get(publicId);return row?{status:'hit',memberId,publicId,installationScope:'install-1',rawBody:row.body,requestId:row.requestId,acquiredAt:now,expiresAt:now+365*86400000,encrypted:true}:{status:'miss'};},
  memberCourseV2Acquire:async input=>{assert.match(input.requestId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);acquired.push(input);return{body:JSON.stringify(bodies.get(input.publicId)),sourceReceipt:'opaque-native-verified-receipt',peerCertificateDERBase64:'opaque-peer',requestId:input.requestId,acquiredAt:now,expiresAt:now+365*86400000};},
  memberCourseV2Store:async input=>{cached.set(input.publicId,{body:input.body,requestId:input.requestId});return{stored:true,memberId:member,publicId:input.publicId,installationScope:'install-1',acquiredAt:now,expiresAt:now+365*86400000,encrypted:true};},
 };
 const host={memberId:member,currentMember:()=>member,ownerAllowed:()=>false,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=> 'member-session',now:()=>now},stages=[];
 const gateway=createCompleteGateway(bridge,host,undefined,{memberDiscovery:{origin:'https://gateway.example.test',publishableKey:'sb_publishable_fixture123456',discover:async()=>search,diagnostic:(stage,code)=>stages.push([stage,code])}});
 try{
  const {createMemberCourseFlow}=load('soulgolf/memberCourses/flow.ts');
  const rows=candidates.map((candidate,index)=>({
    ...candidateCourse(candidate,search),name:candidate.name.replace("'",''),key:`directory-${index}`,source:'verified-directory',
    course:{id:`directory-${index}`,source:'OpenGolfAPI'},
  }));
  const flow=createMemberCourseFlow({
    member,currentMember:()=>member,verify:async()=>{},foreground:()=>true,geometry:gateway,
    provider:{id:'fixture',directory:()=>({courses:rows,note:''})},nearby:async()=>({latitude:0,longitude:0}),
  });
  flow.browseVerifiedDirectory();
  for(const [index,candidate] of candidates.entries()){
   const course=rows[index];
   assert.equal(await flow.preview(course),true);
   assert.ok(!flow.getSnapshot().candidateSelection,'a unique exact signed match opens directly from New Round');
   const map=flow.getSnapshot().map;
   assert.equal(map.complete.read().publicId,candidate.publicId);
   assert.equal(map.holes().length,18);
   const options=map.fieldRoundOptions();
   assert.equal(options.length,1);
   assert.equal(options[0].publicId,candidate.publicId);
   assert.equal(options[0].courseName,candidate.name);
   assert.ok(options[0].teeId>0);
   assert.equal(flow.discoveryCandidate(course).publicId,candidate.publicId);
   assert.equal(await flow.preview(course),true);
   assert.equal(flow.getSnapshot().map,map,'returning to the same course preserves the verified map');
  }
  flow.dispose();
  assert.equal(acquired.length,2);assert.equal(new Set(acquired.map(value=>value.requestId)).size,2);assert.deepEqual(acquired.map(value=>value.publicId),candidates.map(value=>value.publicId));assert.deepEqual(acquired.map(value=>value.discoveryReceipt),candidates.map(()=>search.discoveryReceipt),'the signed discovery receipt is bound into each selected acquisition');assert.equal(cached.size,2);
  assert.deepEqual(stages.map(([stage])=>stage),candidates.flatMap(()=>[
   'course_discovery_started','course_discovery_returned','course_cache_read_started',
   'course_cache_miss','course_acquisition_started','course_acquisition_returned',
  ]));
 }finally{gateway.dispose();}
});

test('reviewed directory identity opens an exact signed provider ID despite a different mailing locality',async()=>{
 const {createCompleteGateway}=load('soulgolf/completeCourse/nativeGateway.ts');
 const {CourseBookingDiscovery}=load('soulgolf/canonical/src/data/teeTimes/discovery.ts');
 const course=new CourseBookingDiscovery({search:()=>assert.fail('Public search must not run')},{}).directory().courses.find(row=>row.booking?.key==='stony-ford');
 assert.ok(course);
 const member='123e4567-e89b-42d3-a456-426614174000',publicId='2XS4FGGP';
 assert.equal(load('soulgolf/completeCourse/reviewedDirectory.ts').reviewedDirectoryBinding(course)?.publicId,publicId);
 const signedCandidate={publicId,name:course.name,city:'Montgomery',regionCode:'NY',countryCode:'US',postalCode:'12549'};
 let candidates=[signedCandidate],opened=0;
 const host={memberId:member,currentMember:()=>member,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=> 'member-session',now:()=>now};
 const bridge={
  memberCourseV2Open:async({publicId:id})=>{
   assert.equal(id,publicId);opened++;
   return{status:'hit',memberId:member,publicId,installationScope:'install-1',rawBody:JSON.stringify(body(publicId,course.name,51000)),requestId:'cache-fixture',acquiredAt:now,expiresAt:now+365*86400000,encrypted:true};
  },
  memberCourseV2Acquire:async()=>assert.fail('Cache hit must not acquire a scorecard'),
  memberCourseV2Store:async()=>assert.fail('Cache hit must not write a scorecard'),
 };
 const gateway=createCompleteGateway(bridge,host,undefined,{memberDiscovery:{discover:async()=>receipt(candidates)}});
 try{
  const ready=await gateway.readiness(course);
  assert.equal(ready.ready,true,ready.reason);
  assert.equal(opened,1);
  gateway.clear();
  candidates=[{...signedCandidate,publicId:'DIFFERENT-PROVIDER',city:course.city,postalCode:course.zip}];
  assert.equal((await gateway.readiness(course)).ready,false,'a different signed provider ID cannot inherit the reviewed binding');
  assert.equal(opened,1);
 }finally{gateway.dispose();}
});

test('conflicting or missing signed course matches never open an unrelated scorecard',async()=>{
 const {createCompleteGateway}=load('soulgolf/completeCourse/nativeGateway.ts');
 const member='123e4567-e89b-42d3-a456-426614174000';
 const candidate={publicId:'UNSEEN-AMBIGUOUS-11',name:'Riverside Golf',city:'Ottawa',regionCode:'ON',countryCode:'CA',postalCode:'K1A 0B1'};
 const rows=[[],[candidate,{...candidate,publicId:'UNSEEN-AMBIGUOUS-22'}],[{...candidate,postalCode:'K1A 0B2'}]];
 const course={key:'directory-fixture',source:'verified-directory',name:candidate.name,city:candidate.city,state:candidate.regionCode,countryCode:candidate.countryCode,zip:candidate.postalCode};
 for(const candidates of rows){
  const bridge={
   memberCourseV2Open:async()=>assert.fail('Unverified identity must not open a course cache'),
   memberCourseV2Acquire:async()=>assert.fail('Unverified identity must not acquire a scorecard'),
   memberCourseV2Store:async()=>assert.fail('Unverified identity must not write a scorecard'),
  };
  const host={memberId:member,currentMember:()=>member,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=> 'member-session',now:()=>now};
  const gateway=createCompleteGateway(bridge,host,undefined,{memberDiscovery:{discover:async()=>receipt(candidates)}});
  try{
   const result=await gateway.readiness(course);
   assert.equal(result.ready,false);
   assert.equal(result.candidates?.length??0,candidates.length);
  }finally{gateway.dispose();}
 }
});

test('valid encrypted member cache intentionally skips discovery and provider acquisition',async()=>{
 const {createCompleteGateway}=load('soulgolf/completeCourse/nativeGateway.ts'),member='123e4567-e89b-42d3-a456-426614174000',publicId='UNSEEN-CACHED-COURSE-118',source=receipt([{publicId,name:'Harbor Ridge',city:'Kingston',regionCode:'ON',countryCode:'CA'}]),acquired=[],stages=[];
 const cachedBody=body(publicId,'Harbor Ridge',71000),bridge={
  memberCourseV2Open:async()=>({status:'hit',memberId:member,publicId,installationScope:'install-1',rawBody:JSON.stringify(cachedBody),requestId:'cache-request-1',acquiredAt:now,expiresAt:now+365*86400000,encrypted:true}),
  memberCourseV2Acquire:async input=>{acquired.push(input);throw Error('valid cache must not acquire');},
  memberCourseV2Store:async()=>{throw Error('valid cache must not be replaced');},
 };
 const gateway=createCompleteGateway(bridge,{memberId:member,currentMember:()=>member,ownerAllowed:()=>false,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=>'member-session',now:()=>now},undefined,{memberDiscovery:{discover:async()=>{throw Error('valid cache must not discover');},diagnostic:(stage,code)=>stages.push([stage,code])}});
 try{const course=candidateCourse({publicId,name:'Harbor Ridge',city:'Kingston',regionCode:'ON',countryCode:'CA'},source),ready=await gateway.readiness(course);assert.equal(ready.ready,true,ready.reason);assert.deepEqual(stages.map(([stage])=>stage),['course_cache_read_started','course_cache_hit']);assert.equal(acquired.length,0);}finally{gateway.dispose();}
});

test('FairwayMapper request uses each selected course receipt and server-resolved OSM identity without a client course table',async()=>{
 const {loadFairwayMapperThumbnail,clearFairwayMapperThumbnailMemoryForTests}=load('soulgolf/fairwaymapper/memberGeometry.ts'),candidates=[{publicId:'UNSEEN-COURSE-GAMMA-403',name:'Harbor Pines',city:'Halifax',regionCode:'NS',countryCode:'CA'},{publicId:'UNSEEN-COURSE-DELTA-774',name:'Maple Summit',city:'Calgary',regionCode:'AB',countryCode:'CA'}],search=receipt(candidates),calls=[];
 clearFairwayMapperThumbnailMemoryForTests();for(let index=0;index<candidates.length;index++){
  const candidate=candidates[index],course=candidateCourse(candidate,search),sourceId=`way/${700001+index}`;
  const feature={type:'Feature',geometry:{type:'LineString',coordinates:[[-63.57+index,44.65],[-63.569+index,44.651],[-63.568+index,44.652]]},properties:{kind:'hole',hole:1,sourceId,source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'}};
  const payload={schemaVersion:'soulgolf.fairwaymapper-course-geometry.v2',courseId:candidate.publicId,osmRef:{type:'way',id:700001+index},sourceSHA256:(index?'b':'a').repeat(64),sourceURL:'https://api.fairwaymapper.com/api/interpreter',attribution:'© OpenStreetMap contributors · ODbL-1.0',license:'ODbL-1.0',fetchedAt:now-1000,expiresAt:now+60_000,thumbnail:{scope:'hole-one',holeNumber:1,holeOneMapping:'unique',features:[feature]}};
  const result=await loadFairwayMapperThumbnail({origin:'https://gateway.example.test',publishableKey:'sb_publishable_fixture123456',accessToken:'fixture-jwt',course,now:()=>now,fetcher:async(url,init)=>{assert.doesNotMatch(String(url),/\/v2\/course-discovery$/);calls.push({url,body:JSON.parse(init.body)});return new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}});}});
  assert.equal(result.scope,'hole-one');assert.equal(result.features[0].properties.sourceId,sourceId);assert.equal(calls[index].body.courseId,candidate.publicId);assert.deepEqual(calls[index].body.discoveryReceipt,search.discoveryReceipt);assert.equal('osmRef'in calls[index].body,false,'client does not choose or assert the OSM identity');
 }
 assert.equal(calls.length,2);assert.notEqual(calls[0].body.courseId,calls[1].body.courseId);
});


// These tests drive the actual UI course-flow controller, not just its gateway.
function directorySelectionFixture(ambiguous=false){
 const {createMemberCourseFlow}=load('soulgolf/memberCourses/flow.ts');
 const row={key:'directory:fixture',name:'Fixture Golf',city:'Kingston',state:'NY',countryCode:'US',source:'verified-directory'};
 let chosen=null,receives=0,disposed=0,readinessCalls=0,clears=0;
 const map={classification:'LOCAL_TEST_FIXTURE',courseName:row.name,complete:{read:()=>({publicId:'SYNTHETIC-PROVIDER-01'})},holes:()=>[1,2],selectHole:()=>true,dispose:()=>{disposed++;}};
 const provider={id:'course-discovery-official-links',directory:()=>({courses:[row],note:''}),search:async()=>({courses:[row],note:''})};
 const geometry={customerReceive:true,selectionIdentity:()=>chosen?'member-course:'+chosen:'directory:'+row.key,
  readiness:async()=>{readinessCalls++;if(ambiguous&&!chosen)return{ready:false,reason:'Choose',candidates:[{publicId:'SYNTHETIC-PROVIDER-01',name:row.name}]};chosen='SYNTHETIC-PROVIDER-01';return{ready:true,ticket:'fixture-'+readinessCalls,reason:''};},
  selectCandidate:(_row,publicId)=>{chosen=publicId;return true;},receive:async()=>{receives++;return map;},clear:()=>{clears++;chosen=null;},dispose:()=>{}};
 const flow=createMemberCourseFlow({member:'fixture',currentMember:()=> 'fixture',verify:async()=>{},foreground:()=>true,nearby:async()=>({latitude:0,longitude:0}),provider,geometry});
 return{flow,row,map,counts:()=>({receives,disposed,readinessCalls,clears})};
}
test('reselecting a directory course keeps the resolved provider identity and verified map',async()=>{
 const {flow,row,map,counts}=directorySelectionFixture();
 assert.equal(await flow.preview(row),true);assert.equal(flow.getSnapshot().map,map);
 flow.back();assert.equal(await flow.preview(row),true);assert.equal(flow.getSnapshot().map,map);
 assert.deepEqual(counts(),{receives:1,disposed:0,readinessCalls:1,clears:0});
 flow.back();assert.equal(await flow.open(row),true);assert.equal(flow.getSnapshot().map,map);
 assert.deepEqual(counts(),{receives:1,disposed:0,readinessCalls:1,clears:0});
 flow.dispose();
});
test('explicit provider choice survives opening when there is no attached map',async()=>{
 const {flow,row,map,counts}=directorySelectionFixture(true);
 assert.equal(await flow.preview(row),true);assert.equal(flow.getSnapshot().candidateSelection.candidates.length,1);
 assert.equal(await flow.chooseCourseCandidate(row,'SYNTHETIC-PROVIDER-01'),true);
 assert.equal(flow.getSnapshot().map,map);assert.equal(counts().receives,1);assert.equal(counts().clears,0);
 flow.dispose();
});
test('expired attached discovery receipt does not block an independently verified encrypted cache',async()=>{
 const {createCompleteGateway}=load('soulgolf/completeCourse/nativeGateway.ts'),member='123e4567-e89b-42d3-a456-426614174000',publicId='EXPIRED-SEARCH-RECEIPT-FIXTURE',candidate={publicId,name:'Fixture Course',city:'Kingston',regionCode:'ON',countryCode:'CA'},search={...receipt([candidate]),expiresAt:now-1};
 const bridge={memberCourseV2Open:async()=>({status:'hit',memberId:member,publicId,installationScope:'install-1',rawBody:JSON.stringify(body(publicId,candidate.name,81000)),requestId:'cached-fixture',acquiredAt:now,expiresAt:now+365*86400000,encrypted:true}),memberCourseV2Acquire:async()=>{throw Error('must not acquire');},memberCourseV2Store:async()=>{throw Error('must not store');}};
 const gateway=createCompleteGateway(bridge,{memberId:member,currentMember:()=>member,ownerAllowed:()=>false,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=> 'member-session',now:()=>now},undefined,{memberDiscovery:{discover:async()=>{throw Error('must not rediscover a valid cache');}}});
 try{const course=candidateCourse(candidate,search),ready=await gateway.readiness(course);assert.equal(ready.ready,true,ready.reason);const map=await gateway.receive(course,ready.ticket);assert.equal(map.holes().length,18);}finally{gateway.dispose();}
});


test('a public listing without country metadata retains the selected discovery query scope', async()=>{
 const {createMemberDiscoveryProvider}=load('soulgolf/memberCourses/memberDiscoveryProvider.ts');
 const row={key:'public-one',name:'Seaside Links',city:'Dublin',state:'D',source:'course-api',
  course:{id:'public-listing-id',source:'OpenGolfAPI'}};
 const base={id:'public',directory:()=>({courses:[],note:''}),search:async()=>({courses:[row],note:''})};
 const member='123e4567-e89b-42d3-a456-426614174000',context={
  memberId:member,currentMember:()=>member,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=>'test-session',
  origin:'https://gateway.example.test',publishableKey:'sb_publishable_fixture123456',now:()=>now,
  fetcher:async()=>new Response(null,{status:503}),
 };
 const provider=createMemberDiscoveryProvider(base,context);
 const result=await provider.search({countryCode:'IE',courseName:'Seaside Links',location:'',radiusMiles:25});
 const [course]=result.courses;
 assert.equal(course.countryCode,undefined,'the public listing did not supply a country');
 assert.equal(course.discoveryCountryCode,'IE');
 const {createMemberCourseV2Gateway}=load('soulgolf/completeCourse/memberV2Gateway.ts');
 let query;
 const gateway=createMemberCourseV2Gateway({},context,undefined,{...context,fetcher:async(_url,request)=>{
  query=JSON.parse(request.body);return new Response(null,{status:503});
 }});
 try {
  assert.equal((await gateway.readiness(course)).ready,false);
  assert.deepEqual(query,{name:row.name,countryCode:'IE',city:row.city,regionCode:row.state});
 } finally {gateway.dispose();}
});

test('signed discovery diagnoses the first failure with a fresh ID and no private inputs',async()=>{
 const {canonicalDiscoveryQuery,discoverMemberCourse,traceCourseDiscovery}=load('soulgolf/completeCourse/memberCourseDiscovery.ts');
 const valid=receipt([{publicId:'PRIVATE-COURSE-ID',name:'Private course name'}]);
 const json=(payload,status=200,headers={'cache-control':'private, no-store'})=>new Response(JSON.stringify(payload),{status,headers});
 const cases=[
  ['discovery_local_validation',undefined,undefined,null],
  ['discovery_transport_failed',undefined,()=>{throw new Error('private transport details');}],
  ['discovery_http_rate_limited',429,()=>json({error:'private body'},429)],
  ['discovery_http_error',403,()=>json({error:'private body'},403)],
  ['discovery_response_rejected',200,()=>json(valid,200,{})],
  ['discovery_response_rejected',200,()=>new Response('{',{headers:{'cache-control':'no-store'}})],
  ['discovery_receipt_rejected',200,()=>json({...valid,discoveryReceipt:null})],
  ['discovery_no_candidates',200,()=>json({...valid,candidates:[]})],
  ['signed_course_candidates_received',undefined,()=>json(valid)],
 ];
 const ids=new Set();
 for(const [code,status,reply,country='US'] of cases){
  const events=[];
  let requestId;
  const run=traceCourseDiscovery((...event)=>events.push(event),'member_course_identity_lookup',attemptId=>discoverMemberCourse({
   origin:'https://private.example.test',publishableKey:'sb_publishable_fixture123456',accessToken:'private token',
   query:canonicalDiscoveryQuery({name:'Private course name',countryCode:country}),attemptId,now:()=>now,
   fetcher:(url,init)=>{requestId=init.headers['x-soulgolf-discovery-attempt'];return reply();},
  }));
  const success=code==='signed_course_candidates_received';
  if(success)await run;else await assert.rejects(run);
  const id=events[0][2].attemptId;
  assert.match(id,/^[a-f0-9-]{36}$/);
  assert.equal(ids.has(id),false);
  ids.add(id);
  assert.equal(requestId,reply?id:undefined);
  assert.deepEqual(events,[
   ['course_discovery_started','member_course_identity_lookup',{attemptId:id,httpStatus:undefined}],
   [success?'course_discovery_returned':'course_discovery_failed',code,{attemptId:id,httpStatus:status}],
  ]);
 }
});

test('New Round entry lists Monroe without spending its signed discovery slot',async()=>{
 const read=require('node:fs').readFileSync;
 assert.match(read('soulgolf/SoulGolfClubhouse.tsx','utf8'),/onNewRound=\{\(\)=>choose\('courses'\)\}/);
 assert.match(read('soulgolf/SoulGolfHostScreen.tsx','utf8'),/CourseExplorer:.*memberSearch=\{memberCourses\?<MemberCoursesScreen/);
 assert.match(read('soulgolf/memberCourses/MemberCoursesScreen.tsx','utf8'),/initialNearbyDiscovery\.current\(flow,!!resumeRoundRequest\|\|view==='map'\|\|view==='satellite'\)\)void flow\.searchNearbyIfPermitted/);

 const {createMemberDiscoveryProvider}=load('soulgolf/memberCourses/memberDiscoveryProvider.ts');
 const {createMemberCourseFlow}=load('soulgolf/memberCourses/flow.ts');
 const {createMemberCourseV2Gateway}=load('soulgolf/completeCourse/memberV2Gateway.ts');
 const member='123e4567-e89b-42d3-a456-426614174000',origin={latitude:41.3,longitude:-74.2};
 const candidate={publicId:'SYNTHETIC-MONROE-SLOT',name:'Monroe Country Club',city:'Monroe',regionCode:'NY',countryCode:'US'};
 const directory={key:'monroe-directory-fixture',name:candidate.name,city:candidate.city,state:'NY',countryCode:'US',source:'verified-directory',course:{id:'public-directory-fixture',location:origin}};
 const discovery={...receipt([candidate]),suggestedPublicId:candidate.publicId};
 let clock=now,slot=null,publicLists=0;
 const signedQueries=[],acquisitions=[];
 const fetcher=async(url,init)=>{
  assert.match(String(url),/\/v2\/course-discovery$/);
  const bucket=Math.floor(clock/60_000);
  const query=JSON.parse(init.body);
  signedQueries.push(query);
  if(slot===bucket)return new Response('{}',{status:429});
  slot=bucket;
  return new Response(JSON.stringify(discovery),{headers:{'cache-control':'no-store'}});
 };
 const listing={availability:'live',courses:[directory],note:''};
 const auth={memberId:member,currentMember:()=>member,verifyMember:async()=>{},foreground:()=>true,accessToken:async()=> 'fixture-token',now:()=>clock};
 const gatewayConfig={origin:'https://gateway.example.test',publishableKey:'sb_publishable_fixture123456',fetcher};
 const provider=createMemberDiscoveryProvider({id:'public-fixture',directory:()=>listing,search:async()=>listing,searchNearby:async()=>{publicLists++;return listing;}},{...auth,...gatewayConfig});
 const geometry=createMemberCourseV2Gateway({
  memberCourseV2Open:async()=>({status:'miss'}),
  memberCourseV2Acquire:async input=>{
   acquisitions.push(input);
   return {body:JSON.stringify(body(candidate.publicId,candidate.name,41000)),requestId:input.requestId,acquiredAt:clock,expiresAt:clock+365*86400000,sourceReceipt:'native-verified',peerCertificateDERBase64:'native-peer'};
  },
  memberCourseV2Store:async()=>({stored:true,memberId:member,publicId:candidate.publicId,installationScope:'fixture-install',acquiredAt:clock,expiresAt:clock+365*86400000,encrypted:true}),
 },auth,undefined,gatewayConfig);
 const flow=createMemberCourseFlow({member,currentMember:()=>member,verify:auth.verifyMember,foreground:auth.foreground,provider,geometry,nearby:async()=>origin,nearbyPermitted:async()=>true});
 try{
  assert.equal(await flow.searchNearbyIfPermitted(),true);
  assert.equal(publicLists,1);
  assert.equal(slot,null);
  assert.deepEqual(signedQueries,[]);
  const row=flow.getSnapshot().results[0];
  assert.equal(row.name,'Monroe Country Club');
  assert.equal(await flow.preview(row),true);
  assert.deepEqual(signedQueries.map(query=>query.name),['Monroe Country Club']);
  assert.equal(acquisitions[0].publicId,candidate.publicId);
  assert.deepEqual(acquisitions[0].discoveryReceipt,discovery.discoveryReceipt);
  assert.equal(flow.getSnapshot().map.complete.read().publicId,candidate.publicId);

  // Explicit nearby discovery still uses the next slot. A refreshed public
  // list can reuse that exact signed selection without another search.
  flow.back();
  clock+=60_000;
  assert.equal(await flow.refreshNearby(),true);
  assert.equal(signedQueries.length,2);
  assert.equal(await flow.searchNearbyIfPermitted(),true);
  const withReceipt=flow.getSnapshot().results[0];
  assert.equal(withReceipt.course.id,candidate.publicId);
  assert.equal(await flow.preview(withReceipt),true);
  assert.equal(signedQueries.length,2);
  assert.deepEqual(acquisitions.at(-1).discoveryReceipt,discovery.discoveryReceipt);
 }finally{flow.dispose();}
});

test('owner cache preview opens a previously verified course without signed search or acquisition',async()=>{
 const {createMemberCourseFlow}=load('soulgolf/memberCourses/flow.ts');
 const {createMemberCourseV2Gateway}=load('soulgolf/completeCourse/memberV2Gateway.ts');
 const member='123e4567-e89b-42d3-a456-426614174000',publicId='SYNTHETIC-CACHED-OVERVIEW',calls=[];
 const auth={memberId:member,currentMember:()=>member,foreground:()=>true,verifyMember:async()=>{},accessToken:async()=> 'fixture',now:()=>now};
 const gateway=createMemberCourseV2Gateway({
  memberCourseV2Open:async input=>{calls.push(input.publicId);return input.publicId===publicId?{status:'hit',memberId:member,publicId,encrypted:true,installationScope:'fixture',rawBody:JSON.stringify(body(publicId,'Cached fixture',41000)),requestId:'cached-fixture',acquiredAt:now,expiresAt:now+365*86400000}:{status:'miss'};},
  memberCourseV2Acquire:async()=>assert.fail('cache preview must never acquire'),
 },auth,undefined,{discover:async()=>assert.fail('cache preview must never discover')});
 const flow=createMemberCourseFlow({member,currentMember:auth.currentMember,foreground:auth.foreground,verify:auth.verifyMember,geometry:gateway,provider:{id:'fixture'},nearby:async()=>({latitude:0,longitude:0})});
 try{
  assert.equal(await flow.previewCachedCourse('MISSING'),false);
  assert.equal(await flow.previewCachedCourse(publicId),true);
  assert.deepEqual(calls,['MISSING',publicId]);
  assert.equal(flow.getSnapshot().selected.course.location,undefined);
  assert.equal(flow.getSnapshot().map.complete.read().publicId,publicId);
 }finally{flow.dispose();}
});


test('Browse pagination does not spend another signed discovery request for the same search',async()=>{
 const {createMemberDiscoveryProvider}=load('soulgolf/memberCourses/memberDiscoveryProvider.ts');
 const course={key:'public-page-2',name:'North Dunes',source:'course-api'};
 const base={id:'public',directory:()=>({courses:[],note:''}),search:async(_filters,_signal,offset)=>{
  assert.equal(offset,20);
  return {courses:[course],note:'',nextOffset:40};
 }};
 const provider=createMemberDiscoveryProvider(base,{
  memberId:'member-fixture',currentMember:()=> 'member-fixture',foreground:()=>true,
  verifyMember:async()=>assert.fail('Only the first page performs signed discovery'),
 });
 const page=await provider.search({countryCode:'US'},undefined,20);
 assert.equal(page.nextOffset,40);
 assert.deepEqual(page.courses,[{...course,discoveryCountryCode:'US'}]);
});
