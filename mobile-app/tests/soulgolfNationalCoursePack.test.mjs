import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {gzipSync} from 'node:zlib';
import * as pako from 'pako';
import {programVisualSource} from './support/programVisualSource.mjs';

const source=programVisualSource();
const {decodeNationalCoursePack,nationalPackMatchesCourse,nationalCourseLayout,nationalGreenPoints,
  nationalRoundReference,validNationalRoundReference,fetchNationalCoursePack,nationalPreviewOrigin}=source.load('soulgolf/satellite/nationalCoursePack.ts');
const {nationalGreenDistanceRows}=source.load('soulgolf/satellite/mapReferenceDistances.ts');
const {prepareNationalWatchImages}=source.load('soulgolf/satellite/manualWatchHoleImage.ts');
const {layoutFlyoverTrack}=source.load('soulgolf/satellite/holeFlyover.ts');
const {saveRoundMapReferences}=source.load('soulgolf/satellite/savedRoundMaps.ts');
const {newLocalCourseRound}=source.load('soulgolf/fieldRound.ts');

const publicId='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
function syntheticPack(){
 const holes=Array.from({length:9},(_,index)=>{
  const x=-78.95+index*.002,y=33.72;
  const tee=[x,y],center=[x,y+.003],front=[x,y+.00285],back=[x,y+.00315];
  return {number:index+1,osmRoute:`way/${index+500}`,path:[tee,[x,y+.0015],center],
   green:{reference:center,front,center,back,tee,polygon:[[[x-.00015,front[1]],[x+.00015,front[1]],
    [x+.00015,back[1]],[x-.00015,back[1]],[x-.00015,front[1]]]]},routeSourceId:'map',greenSourceId:'map'};
 });
 return {schema:'soulgolf-national-course-pack-v1',revision:'a'.repeat(64),
  identity:{publicCourseId:publicId,courseId:'OGA-'+publicId,name:'Example Nine',city:'Example',state:'SC',countryCode:'US',postalCode:'29570',physicalHoles:9},
  geometry:{license:'ODbL-1.0',attribution:'© OpenStreetMap contributors · ODbL 1.0',sourceURL:'https://www.openstreetmap.org/copyright',sources:{map:{url:'https://www.openstreetmap.org/copyright',date:'2026-12-17',sha256:null,attribution:'ODbL-1.0 · OpenStreetMap'}},holes},
  scorecardStatus:'published',scorecard:{provider:'ClubScorecard',id:publicId,sourceURL:'https://example.org/scorecard',attribution:'Example Nine · published scorecard',documentDate:'2026-12-17',tees:[{name:'White',group:'male',courseRating:34,slopeRating:110,totalYards:3150,holes:Array.from({length:9},(_,index)=>({number:index+1,yards:350,par:4,handicap:index+1}))}]}};
}
function selection(pack){const i=pack.identity;return {key:'course:'+i.publicCourseId,source:'course-api',name:i.name,city:i.city,state:i.state,zip:i.postalCode,countryCode:i.countryCode,course:{id:i.publicCourseId,source:'OpenGolfAPI / OpenStreetMap (coarse)',demo:false}};}

const snapshotPath='soulgolf/satellite/data/nationalCourseSnapshot.json';
const testChannel={EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE:'bundled-test',EXPO_PUBLIC_SOULANOVA_CHANNEL:'v2-internal-testflight'};
const hostedOrigin='https://rhkaerduobytsmezllpe.supabase.co';
const hostedChannel={...testChannel,EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE:'hosted-test',EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN:hostedOrigin};
const externalChannel={...hostedChannel,EXPO_PUBLIC_SOULANOVA_CHANNEL:'v2-external-testflight'};
const releaseChannel={...hostedChannel,EXPO_PUBLIC_SOULANOVA_CHANNEL:'production',EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE:'hosted-live',EXPO_PUBLIC_SOULANOVA_V2_RELEASE:'true'};
function snapshotSource(snapshot,env=testChannel){
 return programVisualSource(390,844,file=>file===snapshotPath?JSON.stringify(snapshot):readFileSync(file,'utf8'),{
  env,pakoBoundary:pako,asyncStorage:{getItem:async()=>null,setItem:async()=>{},removeItem:async()=>{}},
 });
}

test('the internal snapshot serves an exact course and can restore its revision entirely offline',async()=>{
 const pack=syntheticPack(),snapshot={schema:'soulgolf-national-testflight-snapshot-v1',snapshotId:'a'.repeat(64),
  packs:{[publicId]:gzipSync(JSON.stringify(pack)).toString('base64')}};
 const preview=snapshotSource(snapshot),{readBundledNationalPack,bundledNationalTestFlight,decodeBundledNationalPack}=preview.load('soulgolf/satellite/bundledNationalCourse.ts');
 assert.equal(bundledNationalTestFlight(),true);
 assert.deepEqual(readBundledNationalPack(publicId),pack);
 assert.equal(readBundledNationalPack(publicId,'b'.repeat(64)),null);
 assert.equal(decodeBundledNationalPack({...snapshot,packs:{[publicId]:'invalid-data'}},publicId),null);
 assert.equal(snapshotSource(snapshot,{}).load('soulgolf/satellite/bundledNationalCourse.ts').readBundledNationalPack(publicId),null);
 const {restoreNationalCoursePack}=preview.load('soulgolf/satellite/useNationalCoursePack.ts');
 const ref=nationalRoundReference(nationalCourseLayout(pack),'course:'+publicId);
 assert.deepEqual(await restoreNationalCoursePack(ref),pack);
 // An older round remains resumable if its verified revision predates the hosted catalogue.
 assert.deepEqual(await snapshotSource(snapshot,hostedChannel).load('soulgolf/satellite/useNationalCoursePack.ts').restoreNationalCoursePack(ref,undefined,'member-fixture'),pack);
});

test('the hosted request binds the member token, exact course and optional revision to the isolated endpoint',async()=>{
 const pack=syntheticPack(),preview=programVisualSource(390,844,undefined,{env:hostedChannel});
 const {hostedNationalTestFlight,hostedNationalCourseEnabled,fetchHostedNationalPack}=preview.load('soulgolf/satellite/hostedNationalCourse.ts');
 assert.equal(hostedNationalTestFlight(),true);
 assert.equal(hostedNationalTestFlight('hosted-test','v2-external-testflight',hostedOrigin),true);
 assert.equal(hostedNationalTestFlight('hosted-test','production',hostedOrigin),false);
 assert.equal(hostedNationalTestFlight('hosted-test','v2-internal-testflight','https://example.org'),false);
 assert.equal(hostedNationalCourseEnabled('hosted-live','production',hostedOrigin,'true'),true);
 assert.equal(hostedNationalCourseEnabled('hosted-live','production',hostedOrigin,'false'),false);
 assert.equal(hostedNationalCourseEnabled('hosted-live','production','https://example.org','true'),false);
 assert.equal(hostedNationalCourseEnabled('hosted-test','production',hostedOrigin,'true'),false);
 const input={origin:hostedOrigin,accessToken:'verified-session',id:publicId,revision:pack.revision};
 let calls=0;
 const result=await fetchHostedNationalPack(input,async(url,init)=>{
  calls++;assert.equal(url,hostedOrigin+'/functions/v1/soulgolf-national-v2');
  assert.equal(init.headers.Authorization,'Bearer verified-session');
  assert.deepEqual(JSON.parse(init.body),{action:'course',publicCourseId:publicId,revision:pack.revision});
  return Response.json(pack);
 });
 assert.equal(result.kind,'available');assert.deepEqual(result.pack,pack);
 assert.equal((await fetchHostedNationalPack({...input,origin:'https://example.org'},()=>{calls++;})).kind,'denied');
 assert.equal(calls,1);
 assert.equal((await fetchHostedNationalPack(input,async()=>new Response(null,{status:404}))).kind,'missing');
 assert.equal((await fetchHostedNationalPack(input,async()=>new Response(null,{status:403}))).kind,'denied');
 assert.equal((await fetchHostedNationalPack({...input,revision:'b'.repeat(64)},async()=>Response.json(pack))).kind,'missing');
});

test('an alternate listing can recover verified hole geometry without accepting a different locality',async()=>{
 const pack=syntheticPack();
 const {nationalMapIdentity}=source.load('soulgolf/satellite/nationalCoursePack.ts');
 const {fetchHostedNationalPack}=source.load('soulgolf/satellite/hostedNationalCourse.ts');
 const {name,city,state,postalCode}=pack.identity;
 const identity=nationalMapIdentity(name.toLowerCase(),city,state,postalCode+'-1234');
 assert.ok(identity);
 assert.equal(nationalMapIdentity(name,city,state,undefined),undefined);
 const input={origin:hostedOrigin,accessToken:'verified-session',identity};
 const result=await fetchHostedNationalPack(input,async(_,init)=>{
  assert.deepEqual(JSON.parse(init.body),{action:'match-course',...identity});
  return Response.json(pack);
 });
 assert.equal(result.kind,'available');
 const layout={...nationalCourseLayout(result.pack),geometryFallback:true};
 assert.ok(layout.paths.get(2));
 const reference=saveRoundMapReferences('golfbert-preview-731',undefined,undefined,undefined,layout)?.nationalCourse;
 assert.equal(reference.geometryFallback,true);
 assert.ok(validNationalRoundReference(reference,'golfbert-preview-731'));
 assert.equal(validNationalRoundReference(reference,'golfbert-preview-732'),false);
 const wrongCity={...pack,identity:{...pack.identity,city:'Different City'}};
 assert.equal((await fetchHostedNationalPack(input,async()=>Response.json(wrongCity))).kind,'missing');
});

test('external V2 uses the hosted course catalogue without bundling either private snapshot',()=>{
 const pack=syntheticPack(),snapshot={schema:'soulgolf-national-testflight-snapshot-v1',snapshotId:'a'.repeat(64),
  packs:{[publicId]:gzipSync(JSON.stringify(pack)).toString('base64')}};
 const preview=snapshotSource(snapshot,externalChannel);
 assert.equal(preview.load('soulgolf/satellite/hostedNationalCourse.ts').hostedNationalTestFlight(),true);
 assert.equal(preview.load('soulgolf/satellite/bundledNationalCourse.ts').readBundledNationalPack(publicId),null);
 function loadMetro(env){
  const module={exports:{}},config={resolver:{}};
  const privateFiles=[];
  runInNewContext(readFileSync('metro.config.js','utf8'),{module,__dirname:'/mobile',process:{env},require(name){
   if(name==='expo/metro-config')return {getDefaultConfig:()=>config};
   if(name==='node:fs')return {existsSync:file=>{privateFiles.push(file);return true;},readFileSync:()=>JSON.stringify({entries:[{filename:'example.mp4'}]})};
   if(name==='node:path')return {join};
   if(name==='node:child_process')return {spawnSync:()=>({status:0})};
   throw Error('Unexpected dependency '+name);
  }});
  return {config:module.exports,privateFiles};
 }
 const external=loadMetro(externalChannel);
 const context={resolveRequest:(_context,name)=>name};
 assert.equal(external.config.resolver.resolveRequest(context,'./data/nationalCourseSnapshot.json','ios'),'./data/nationalCourseSnapshot.json');
 assert.deepEqual(external.privateFiles,[]);
 const production=loadMetro(releaseChannel);
 assert.equal(production.config.resolver.resolveRequest(context,'./data/nationalCourseSnapshot.json','ios'),'./data/nationalCourseSnapshot.json');
 assert.equal(production.config.resolver.resolveRequest(context,'./data/v2RouteCatalog.json','ios'),'./data/v2RouteCatalog.json');
 assert.match(production.config.resolver.resolveRequest(context,'./assets/strength/example.mp4','ios'),/strength-airplay/);
 assert.deepEqual(production.privateFiles,[]);
 const internal=loadMetro(hostedChannel);
 assert.equal(typeof internal.config.resolver.resolveRequest,'function');
 assert.equal(internal.privateFiles.length,2);
 assert.throws(()=>loadMetro({...externalChannel,EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE:'bundled-test'}),/private course snapshot/);
 assert.throws(()=>loadMetro({...externalChannel,EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN:'https://example.org'}),/isolated Development endpoint/);
 assert.throws(()=>loadMetro({...releaseChannel,EXPO_PUBLIC_SOULANOVA_V2_RELEASE:'false'}),/explicit Production V2 release/);
});

for(const [channelLabel,channel] of [['internal',hostedChannel],['external',externalChannel],['production',releaseChannel]])test(`a newly published course loads through the ${channelLabel} V2 selection hook and restores its exact round revision`,async()=>{
 const pack=syntheticPack(),memberId='member-fixture';
 let networkCalls=0,available=false,stored=null,observed;
 const course=selection(pack);
 const session={user:{id:memberId,is_anonymous:false},access_token:'verified-session'};
 const preview=programVisualSource(390,844,undefined,{env:channel,effects:true,
  timers:{setTimeout, setInterval},asyncStorage:{getItem:async()=>stored,setItem:async(_key,value)=>{stored=value;},removeItem:async()=>{}},
  supabaseBoundary:{supabaseProjectUrl:'https://dscbavbnlubfmfhudqwy.supabase.co',supabase:{auth:{getSession:async()=>({data:{session},error:null})}}},
  fetcher:async(_url,init)=>{networkCalls++;assert.equal(init.headers.Authorization,'Bearer verified-session');return available?Response.json(pack):new Response(null,{status:404});},
 });
 const {useNationalCoursePack,restoreNationalCoursePack}=preview.load('soulgolf/satellite/useNationalCoursePack.ts');
 function Probe({enabled}){observed=useNationalCoursePack(course,enabled,memberId);return null;}
 const draw=enabled=>{preview.expand({type:Probe,props:{enabled}});preview.flushEffects();};
 async function settle(enabled){draw(enabled);await new Promise(resolve=>setTimeout(resolve,10));draw(enabled);}
 await settle(true);assert.equal(observed.pack,null);assert.equal(observed.pending,false);
 // The publisher adds this course while the identical installed client is running.
 available=true;
 await settle(false);await settle(true);
 assert.equal(observed.layout?.nationalDelivery,'hosted');assert.equal(observed.pack.revision,pack.revision);
 assert.equal(networkCalls,2);
 const ref=nationalRoundReference(observed.layout,'course:'+publicId);
 stored=null;
 assert.equal((await restoreNationalCoursePack(ref,undefined,memberId)).revision,pack.revision);
 assert.ok(networkCalls>=3);
});

test('the complete private TestFlight snapshot decodes and supplies every numbered map, flyover and green target',{skip:!process.env.SOULGOLF_TEST_BUNDLED_SNAPSHOT},()=>{
 const snapshot=JSON.parse(readFileSync(process.env.SOULGOLF_TEST_BUNDLED_SNAPSHOT,'utf8'));
 const preview=snapshotSource(snapshot),{readBundledNationalPack}=preview.load('soulgolf/satellite/bundledNationalCourse.ts');
 let holes=0,published=0;
 for(const id of Object.keys(snapshot.packs)){
  const pack=readBundledNationalPack(id);
  assert.ok(pack,`invalid pack ${id}`);
  assert.ok(nationalPackMatchesCourse(pack,selection(pack)),`identity ${id}`);
  const layout=nationalCourseLayout(pack),images=prepareNationalWatchImages(layout,pack.identity.physicalHoles);
  assert.equal(images?.size,pack.identity.physicalHoles,id);
  assert.ok(JSON.stringify([...images].map(([hole,holeImage])=>({hole,holeImage,par:4,yards:400,strokes:null,putts:null}))).length<42_000,id);
  for(const [hole,image] of images){assert.ok(JSON.parse(image).greenTargets.center);assert.ok(layoutFlyoverTrack(layout,hole));}
  holes+=pack.identity.physicalHoles;
  if(pack.scorecard)published++;
 }
 console.log(`Verified ${Object.keys(snapshot.packs).length} bundled courses, ${holes} hole maps and ${published} independent scorecards`);
 assert.ok(holes>=54);
});

test('national packs are source-bound, complete and specific to the selected public course',()=>{
 const pack=syntheticPack();
 assert.ok(decodeNationalCoursePack(pack,publicId));
 assert.ok(nationalPackMatchesCourse(pack,selection(pack)));
 assert.equal(nationalPackMatchesCourse(pack,{...selection(pack),name:'Other Nine'}),false);
 assert.equal(nationalPackMatchesCourse(pack,{...selection(pack),source:'booking'}),false);
 for(const invalid of [
  value=>{value.geometry.holes[1].number=1;},
  value=>{value.geometry.holes[1].osmRoute=value.geometry.holes[0].osmRoute;},
  value=>{value.geometry.holes[0].green.front=[-77,30];},
  value=>{value.geometry.holes[0].green.front=[-78.9505,33.7229];},
  value=>{value.geometry.holes[0].greenSourceId='unlicensed';},
  value=>{value.geometry.license='GolfCore';},
  value=>{value.scorecard.tees[0].holes[1].yards=340;},
  value=>{value.scorecardStatus='review-needed';},
 ]){const value=syntheticPack();invalid(value);assert.equal(decodeNationalCoursePack(value,publicId),null);}
 assert.equal(decodeNationalCoursePack(pack,'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),null);
});

test('all national Watch maps and target coordinates are prepared before play, with a version-bound local-round reference',()=>{
 const pack=syntheticPack(),layout=nationalCourseLayout(pack);
 const images=prepareNationalWatchImages(layout,9);
 assert.equal(images.size,9);
 assert.equal(prepareNationalWatchImages(layout,18),undefined);
 const target=nationalGreenPoints(layout,1),rows=nationalGreenDistanceRows(target.tee,target);
 assert.deepEqual(rows.map(row=>row.key),['green-back','green-center','green-front']);
 const approach=nationalGreenDistanceRows({longitude:target.tee.longitude,latitude:target.center.latitude-.0007},target);
 assert.ok(rows.every((row,index)=>row.yards>approach[index].yards));
 for(const [number,text] of images){const card=JSON.parse(text);assert.equal(card.hole,number);assert.ok(card.greenTargets.front&&card.greenTargets.center&&card.greenTargets.back);assert.ok(text.length<8192);assert.ok(layoutFlyoverTrack(layout,number));}
 const ref=nationalRoundReference(layout,'course:'+publicId);
 assert.deepEqual(saveRoundMapReferences('course:'+publicId,undefined,undefined,undefined,layout).nationalCourse,ref);
 assert.equal(validNationalRoundReference(ref,'course:'+publicId),true);
 assert.equal(validNationalRoundReference(ref,'course:other'),false);
});

test('the preview connection is opt-in, loopback-only and requests one exact course',async()=>{
 assert.equal(nationalPreviewOrigin('local-test','https://some-server.example'),undefined);
 assert.equal(nationalPreviewOrigin('local-test','http://localhost:99999'),undefined);
 assert.equal(nationalPreviewOrigin('production','http://localhost:8765'),undefined);
 const pack=syntheticPack();let request;
 const read=await fetchNationalCoursePack('http://127.0.0.1:8765',publicId,undefined,async url=>{request=url;return {ok:true,text:async()=>JSON.stringify(pack)};});
 assert.equal(request,'http://127.0.0.1:8765/v2/course-packs/'+publicId);assert.equal(read.revision,pack.revision);
});

test('a saved round can restore its exact downloaded public course revision without a provider connection',async()=>{
 const pack=syntheticPack(),preview=programVisualSource(390,844,undefined,{
  asyncStorage:{getItem:async()=>JSON.stringify([pack]),setItem:async()=>{},removeItem:async()=>{}},
 });
 const {restoreNationalCoursePack}=preview.load('soulgolf/satellite/useNationalCoursePack.ts');
 const ref=nationalRoundReference(nationalCourseLayout(pack),'course:'+publicId);
 assert.equal((await restoreNationalCoursePack(ref)).revision,pack.revision);
 assert.equal(await restoreNationalCoursePack({...ref,revision:'b'.repeat(64)}),null);
});

test('an independent published tee card enters the ordinary confirmed round start flow',()=>{
 const pack=syntheticPack(),preview=programVisualSource(390,844),{FallbackScorecard}=preview.load('soulgolf/satellite/FallbackScorecard.tsx');
 const walk=node=>Array.isArray(node)?node.flatMap(walk):node&&typeof node==='object'?[node,...walk(node.props?.children)]:[];
 let selected;
 const tree=preview.expand({type:FallbackScorecard,props:{course:selection(pack),memberId:'test-member',nationalScorecard:pack.scorecard,
  confirmedTeeName:'White · male',onPlay:card=>{selected=card;},showHoleList:false,unavailable:''}});
 const start=walk(tree).find(node=>node.props?.accessibilityLabel==='Start Round');
 assert.equal(start.props.disabled,false);start.props.onPress();
 const round=newLocalCourseRound('member-fixture',selected,9);
 assert.equal(round.holes[0].yards,350);assert.equal(round.teeId,'club-scorecard');assert.equal(round.holesToPlay,9);
});

test('the live national database produces every pilot route, all Watch maps and only the reviewed Palmetto tee set',{skip:!process.env.SOULGOLF_TEST_NATIONAL_DB},()=>{
 const cases=[['a6ea8169-d56d-428c-9872-184fb1225f24','missing',0],['68767aec-5056-48a9-95a9-fae2fe735be4','review-needed',0],['ca872fc5-2a22-4d2b-b67a-b85657bc7aec','published',7]];
 for(const [id,status,count] of cases){
  const raw=execFileSync('python3',['-B','../developer/soulgolf-delivery/national_course_packs.py','--database',process.env.SOULGOLF_TEST_NATIONAL_DB,'--course',id],{encoding:'utf8'});
  const pack=decodeNationalCoursePack(JSON.parse(raw),id);
  assert.ok(pack,id);assert.equal(pack.scorecardStatus,status);assert.equal(pack.scorecard?.tees.length??0,count);assert.ok(nationalPackMatchesCourse(pack,selection(pack)));
  const layout=nationalCourseLayout(pack),images=prepareNationalWatchImages(layout,18);
  assert.equal(layout.paths.size,18);assert.equal(images?.size,18,id);
  assert.ok(JSON.stringify([...images].map(([hole,holeImage])=>({hole,holeImage,par:4,yards:400,strokes:null,putts:null}))).length<42_000);
  for(const [hole,text] of images){
   const card=JSON.parse(text);assert.equal(card.hole,hole);assert.ok(card.greenTargets.front&&card.greenTargets.center&&card.greenTargets.back);assert.ok(layoutFlyoverTrack(layout,hole));
   assert.ok(card.track.every(point=>point.every(value=>value>=0&&value<=1)));
  }
  if(count){const white=pack.scorecard.tees.find(tee=>tee.name==='White'&&tee.group==='male');assert.equal(white.totalYards,6195);}
 }
});
