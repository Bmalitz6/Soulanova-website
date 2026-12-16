import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';

const origin={latitude:42.65,longitude:-73.75};
function openGolfCourse(id,name,osmId,city='Albany',state='NY',latitude=origin.latitude,longitude=origin.longitude){return{id,course_name:name,city,state,latitude,longitude,osm_type:'way',osm_id:osmId,holes:[],tees:[]};}
function response(value){return new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});}

test('nationwide course directory merges public OpenGolf and OSM identities conservatively and never calls STRACKA',async()=>{
 const urls=[];const fetcher=async(url,options={})=>{urls.push({url:String(url),method:options.method??'GET'});if(String(url).startsWith('https://api.opengolfapi.org/'))return response({total:1,courses:[openGolfCourse('og-alpha','Alpha Golf',123)]});if(String(url)==='https://overpass-api.de/api/interpreter')return response({elements:[
  {type:'way',id:123,center:{lat:origin.latitude,lon:origin.longitude},tags:{leisure:'golf_course',name:'Alpha Golf','addr:city':'Albany','addr:state':'New York'}},
  {type:'relation',id:456,center:{lat:42.66,lon:-73.76},tags:{golf:'course',name:'Community Golf','addr:city':'Albany','addr:state':'NY'}}
 ]});throw Error('Unexpected public discovery host '+url);};
 const s=programVisualSource(390,844,undefined,{fetcher,timers:{setTimeout:(fn,ms)=>setTimeout(fn,ms)}}),{OpenGolfProvider}=s.load('soulgolf/canonical/src/data/openGolf.ts'),{CourseDirectoryProvider}=s.load('soulgolf/canonical/src/data/courseDirectory.ts');
 const provider=new CourseDirectoryProvider(new OpenGolfProvider(fetcher),fetcher),result=await provider.search({near:origin,radiusMiles:10});
 assert.equal(result.courses.length,2);const alpha=result.courses.find(course=>course.id==='og-alpha');assert.deepEqual(alpha.osmRef,{type:'way',id:123});assert.ok(result.courses.some(course=>course.id==='osm:relation/456'));
 assert.ok(urls.some(item=>item.url.startsWith('https://api.opengolfapi.org/')));assert.ok(urls.some(item=>item.url==='https://overpass-api.de/api/interpreter'&&item.method==='POST'));
 assert.ok(urls.every(item=>!/stracka/i.test(item.url)));assert.ok(result.courses.every(course=>course.source.includes('OpenStreetMap')||course.source.includes('ODbL')));
});

test('nearby OpenGolf results return without waiting for slower OSM layout enrichment',async()=>{
 let resolvePrimary,resolveOSM;const requests=[];
 const fetcher=(url,options={})=>{const value={url:String(url),method:options.method??'GET'};requests.push(value);return new Promise(resolve=>{if(value.url.startsWith('https://api.opengolfapi.org/'))resolvePrimary=resolve;else if(value.url==='https://overpass-api.de/api/interpreter')resolveOSM=resolve;else assert.fail('Unexpected discovery request '+value.url);});};
 const s=programVisualSource(390,844,undefined,{fetcher,timers:{setTimeout:(fn,ms)=>setTimeout(fn,ms)}}),{OpenGolfProvider}=s.load('soulgolf/canonical/src/data/openGolf.ts'),{CourseDirectoryProvider}=s.load('soulgolf/canonical/src/data/courseDirectory.ts'),provider=new CourseDirectoryProvider(new OpenGolfProvider(fetcher),fetcher);
 const pending=provider.search({near:origin,radiusMiles:10});assert.equal(requests.length,2,'OpenGolf and OSM start concurrently');
 resolvePrimary(response({total:1,courses:[openGolfCourse('og-fast','Fast Golf',321)]}));
 const returned=await Promise.race([pending.then(value=>({value})),new Promise(resolve=>setTimeout(()=>resolve({timeout:true}),900))]);
 assert.ok(returned.value,'primary nearby results should not wait for OSM enrichment');assert.equal(returned.value.courses[0].id,'og-fast');assert.match(returned.value.note,/enrichment is continuing/);
 resolveOSM(response({elements:[{type:'way',id:321,center:{lat:origin.latitude,lon:origin.longitude},tags:{leisure:'golf_course',name:'Fast Golf','addr:city':'Albany','addr:state':'NY'}}]}));
});

test('duplicate provider aliases collapse safely while distinct layouts and conflicting selections remain separate',()=>{
 const s=programVisualSource(),{mergeCourseDirectoryResults,normalizedCourseIdentityName}=s.load('soulgolf/canonical/src/data/courseDirectory.ts');
 const point={latitude:42.65,longitude:-73.75},base={city:'Albany',state:'NY',location:point,holes:[],tees:[],source:'OpenGolfAPI',demo:false};
 assert.equal(normalizedCourseIdentityName('The North Course Golf Club'),'north');
 const sparse={...base,id:'alias-a',name:'The North Course Golf Club',holeCount:18},rich={...base,id:'alias-b',name:'North Golf Course',holeCount:18,providerSelection:{groupPublicId:'group-a',courseId:'same-layout',teeId:'white'},holes:[{number:1,par:4}],tees:[{id:'white',name:'White'}]};
 const distinct={...base,id:'alias-c',name:'North East Course',holeCount:18};
 const conflicted={...base,id:'alias-d',name:'North Course',holeCount:18,providerSelection:{groupPublicId:'group-b',courseId:'different-layout',teeId:'white'}};
 const result=mergeCourseDirectoryResults([sparse,rich,distinct,conflicted],[]);
 assert.equal(result.length,3);assert.equal(result.find(course=>course.id==='alias-b').holes.length,1,'richer scorecard alias wins');
 assert.ok(result.some(course=>course.id==='alias-c'),'East/West/layout-bearing names are retained');
});

test('cross-provider aliases deduplicate across different OSM objects and incomplete locality metadata',()=>{
 const s=programVisualSource(),{mergeCourseDirectoryResults}=s.load('soulgolf/canonical/src/data/courseDirectory.ts');
 const primary={id:'provider-scotts-1',name:'Scotts Corners Golf Course',city:'Scotts Corners',state:'NY',postalCode:'10590',location:{latitude:41.2710,longitude:-73.5960},holes:[],tees:[],source:'OpenGolfAPI',demo:false};
 const mapped={id:'osm:way/7001',name:'Scotts Corner Golf Club',city:'',state:'',location:{latitude:41.2715,longitude:-73.5958},osmRef:{type:'way',id:7001},holes:[],tees:[],source:'FairwayMapper / OpenStreetMap / ODbL-1.0',demo:false};
 const result=mergeCourseDirectoryResults([primary],[mapped]);
 assert.equal(result.length,1,'source object IDs and missing OSM locality tags do not create duplicate course cards');
 assert.equal(result[0].id,primary.id,'the provider course identity remains the visible record');
 assert.deepEqual(result[0].osmRef,mapped.osmRef,'the mapped geometry identity survives the merge');
 assert.match(result[0].source,/FairwayMapper/,'mapped source attribution is preserved for the card renderer');
 const east={...primary,id:'east',name:'Scotts Corners East Golf Course'},west={...primary,id:'west',name:'Scotts Corners West Golf Course'};
 assert.equal(mergeCourseDirectoryResults([east,west],[]).length,2,'layout-bearing East/West course names remain distinct');
});

test('reviewed Stony Ford identity joins Montgomery provider and Campbell Hall FairwayMapper rows without locality rewrites',()=>{
 const s=programVisualSource(),{mergeCourseDirectoryResults}=s.load('soulgolf/canonical/src/data/courseDirectory.ts');
 const provider={id:'og-stony-ford',name:'Stony Ford Golf Course',city:'Montgomery',state:'NY',postalCode:'10916',location:{latitude:41.49,longitude:-74.25},holes:[],tees:[],source:'OpenGolfAPI',demo:false};
 const mapped={id:'osm:way:382389545',name:'Stony Ford Golf Course',city:'Campbell Hall',state:'NY',postalCode:'10916',address:'211 State Route 416',location:{latitude:41.4734893,longitude:-74.2736487},osmRef:{type:'way',id:382389545},holes:[],tees:[],source:'FairwayMapper / OpenStreetMap / ODbL-1.0',demo:false};
 const result=mergeCourseDirectoryResults([provider],[mapped]),{reviewedDirectoryPublicIdForCourseRecord}=s.load('soulgolf/completeCourse/reviewedDirectory.ts');
 assert.equal(result.length,1,'both approved directory sources resolve to one Stony Ford record');
 assert.equal(result[0].id,'og-stony-ford','provider scorecard identity remains the selected row');
 assert.equal(result[0].city,'Montgomery','the provider locality is preserved rather than rewritten');
 assert.deepEqual(result[0].osmRef,{type:'way',id:382389545});
 assert.equal(reviewedDirectoryPublicIdForCourseRecord(result[0]),'2XS4FGGP');
});

test('reviewed Stony Ford join retains conflicting provider layouts and unverified same-name records',()=>{
 const s=programVisualSource(),{mergeCourseDirectoryResults}=s.load('soulgolf/canonical/src/data/courseDirectory.ts');
 const point={latitude:41.49,longitude:-74.25},provider={id:'og-stony',name:'Stony Ford Golf Course',city:'Montgomery',state:'NY',postalCode:'10916',location:point,holes:[],tees:[],source:'OpenGolfAPI',demo:false,providerSelection:{groupPublicId:'2XS4FGGP',courseId:3182,teeId:497961}},mapped={id:'osm:way:382389545',name:'Stony Ford Golf Course',city:'Campbell Hall',state:'NY',postalCode:'10916',location:{latitude:41.4734893,longitude:-74.2736487},osmRef:{type:'way',id:382389545},holes:[],tees:[],source:'FairwayMapper / ODbL-1.0',demo:false};
 assert.equal(mergeCourseDirectoryResults([provider],[mapped]).length,1,'same reviewed public identity and selected provider layout join');
 const conflictingLayout={...mapped,providerSelection:{groupPublicId:'2XS4FGGP',courseId:999,teeId:497961}};
 assert.equal(mergeCourseDirectoryResults([{...provider,osmRef:{type:'way',id:382389545},providerSelection:{...provider.providerSelection,courseId:3182}}],[conflictingLayout]).length,2,'a conflicting course layout is never collapsed, even with the same OSM ref');
 assert.equal(mergeCourseDirectoryResults([{...provider,postalCode:'10001'}],[mapped]).length,2,'same name alone cannot establish identity');
});

test('the member-facing mapped directory returns one Stony Ford row across Montgomery and Campbell Hall sources',async()=>{
 const fetcher=async()=>new Response(JSON.stringify({elements:[]}),{status:200,headers:{'content-type':'application/json'}}),s=programVisualSource(390,844,undefined,{fetcher,timers:{setTimeout:(fn,ms)=>setTimeout(fn,ms),clearTimeout}}),{MappedCourseDirectory}=s.load('soulgolf/fairwaymapper/directory.ts');
 const primary={id:'og-stony-ford',name:'Stony Ford Golf Course',city:'Montgomery',state:'NY',postalCode:'10916',location:{latitude:41.49,longitude:-74.25},holes:[],tees:[],source:'OpenGolfAPI',demo:false};
 const directory=new MappedCourseDirectory({publicDiscovery:true,search:async()=>({courses:[primary],total:1})});
 const result=await directory.search({near:{latitude:41.49,longitude:-74.25},radiusMiles:5});
 const stony=result.courses.filter(course=>/stony ford/i.test(course.name));
 assert.equal(stony.length,1);
 assert.equal(stony[0].city,'Montgomery');
 const {reviewedDirectoryPublicIdForCourseRecord}=s.load('soulgolf/completeCourse/reviewedDirectory.ts');
 assert.equal(reviewedDirectoryPublicIdForCourseRecord(stony[0]),'2XS4FGGP');
 assert.deepEqual(stony[0].osmRef,{type:'way',id:382389545});
});

test('OSM response cache key includes radius, state, city and course-name filters',async()=>{
 const source=await import('node:fs/promises').then(fs=>fs.readFile('soulgolf/canonical/src/data/courseDirectory.ts','utf8'));
 assert.match(source,/\[searchPointKey\(point\), radiusMiles, stateCode\(input\.state \?\? ''\), norm\(input\.city \?\? ''\), norm\(input\.name \?\? ''\)\]/);
 const s=programVisualSource(),{normalizeOSMCourseDirectory}=s.load('soulgolf/canonical/src/data/courseDirectory.ts'),raw={elements:[
  {type:'way',id:101,center:{lat:origin.latitude,lon:origin.longitude},tags:{leisure:'golf_course',name:'North Course','addr:city':'Albany','addr:state':'NY'}},
  {type:'way',id:102,center:{lat:origin.latitude,lon:origin.longitude},tags:{leisure:'golf_course',name:'South Course','addr:city':'Albany','addr:state':'NY'}}
 ]};
 const filters={near:origin,radiusMiles:10,state:'NY',city:'Albany'};
 assert.deepEqual(normalizeOSMCourseDirectory(raw,{...filters,name:'North'}).courses.map(course=>course.name),['North Course']);
 assert.deepEqual(normalizeOSMCourseDirectory(raw,{...filters,name:'South'}).courses.map(course=>course.name),['South Course']);
});

test('nearby radius filtering and distance ordering use only verified coordinates and accept fresh accurate device fixes',()=>{
 const s=programVisualSource(),{courseMiles,coursesByDistance,coursesWithinRadius}=s.load('soulgolf/canonical/src/data/zip.ts'),{nearbyOriginChanged,validNearbyFix}=s.load('soulgolf/canonical/src/domain/nearbyDistance.ts');
 const makeCourse=(id,name,latitude,longitude)=>({id,name,city:'Albany',state:'NY',location:{latitude,longitude},holes:[],tees:[],source:'verified OpenGolf/OSM fixture',demo:false});const point={latitude:41,longitude:-74},near=makeCourse('nearby-near','Nearby',41.01,-74),far=makeCourse('nearby-far','Far',41.2,-74),unknown={...makeCourse('nearby-unknown','Unknown',41,-74),location:undefined};
 assert.ok(courseMiles(near,point)>0);assert.deepEqual(coursesByDistance([far,unknown,near],point).map(value=>value.id),['nearby-near','nearby-far','nearby-unknown']);
 for(const radius of [5,10,25,50]){const inside=makeCourse(`inside-${radius}`,'Inside',41+radius/69.2,-74),outside=makeCourse(`outside-${radius}`,'Outside',41+(radius+.5)/69.2,-74),visible=coursesWithinRadius([outside,unknown,inside],point,radius);assert.ok(visible.includes(inside));assert.ok(!visible.includes(outside));assert.ok(visible.includes(unknown));}
 const now=1_000_000,fix={latitude:41,longitude:-74,accuracy:30,timestamp:now,mocked:false};assert.equal(validNearbyFix(fix,now),true);assert.equal(validNearbyFix({...fix,mocked:true},now),false);assert.equal(validNearbyFix({...fix,timestamp:now-31_000},now),false);assert.equal(validNearbyFix({...fix,accuracy:201},now),false);assert.equal(nearbyOriginChanged(fix,fix,now),false);assert.equal(nearbyOriginChanged(fix,{...fix,latitude:41.001},now),true);
});

test('course-name discovery stays on OpenGolf public search and OSM-only identities never imply an OpenGolf scorecard',async()=>{
 const hosts=[];const fetcher=async(url)=>{hosts.push(String(url));if(String(url).startsWith('https://api.opengolfapi.org/'))return response({total:1,courses:[openGolfCourse('og-name','Named Golf',321)]});throw Error('OSM should not be queried for name-only lookup');};const s=programVisualSource(390,844,undefined,{fetcher,timers:{setTimeout:(fn,ms)=>setTimeout(fn,ms)}}),{OpenGolfProvider}=s.load('soulgolf/canonical/src/data/openGolf.ts'),{CourseDirectoryProvider}=s.load('soulgolf/canonical/src/data/courseDirectory.ts'),p=new CourseDirectoryProvider(new OpenGolfProvider(fetcher),fetcher);
 const result=await p.search({name:'Named'});assert.equal(result.courses[0].id,'og-name');assert.equal(hosts.length,1);assert.equal(hosts[0].startsWith('https://api.opengolfapi.org/'),true);
 await assert.rejects(p.detail('osm:way/321'),/has no OpenGolfAPI scorecard/);assert.deepEqual(await p.holeFeatures('osm:way/321',1),[]);
});

test('member discovery uses Golfbert before mapped results when OpenGolf is limited', async () => {
 const events=[];
 let primaryAvailable=false,secondaryAvailable=true;
 const mappedOrigin={latitude:41.47,longitude:-74.27};
 const fetcher=async(url,options)=>{
  events.push(String(url));
  if(String(url).startsWith('https://api.opengolfapi.org/')) {
   return primaryAvailable
    ? response({courses:[openGolfCourse('open-stony','Stony Ford Golf Course',382389545,'Campbell Hall','NY',41.47,-74.27)],total:1})
    : new Response('{}',{status:429,headers:{'Retry-After':'60'}});
  }
  assert.equal(String(url),'https://overpass-api.de/api/interpreter');
  assert.equal(options.method,'POST');
  return response({elements:[]});
 };
 const {load}=programVisualSource(390,844,undefined,{fetcher,timers:{setTimeout,setInterval}});
 const {OpenGolfProvider}=load('soulgolf/canonical/src/data/openGolf.ts');
 const {MappedCourseDirectory}=load('soulgolf/fairwaymapper/directory.ts');
 const secondary=async(query)=>{
  events.push('golfbert');
  assert.equal(query.name,'Stony Ford');
  if(!secondaryAvailable)throw Error('Golfbert unavailable');
  return [{id:'golfbert-preview-9',name:'Stony Ford',city:'Campbell Hall',state:'NY',
   location:mappedOrigin,tees:[],holes:[],source:'Golfbert',demo:false}];
 };
 const make=()=>new MappedCourseDirectory(new OpenGolfProvider(fetcher),fetcher,secondary);
 const search={name:'Stony Ford',near:mappedOrigin,radiusMiles:10};
 const directory=make();
 assert.equal((await directory.search(search)).courses[0].id,'golfbert-preview-9');
 assert.equal(events.length,2);
 assert.equal(events[1],'golfbert');
 secondaryAvailable=false;
 const fallback=await directory.search(search);
 assert.match(fallback.courses[0].id,/^osm:/);
 assert.deepEqual(events.slice(2),['golfbert','https://overpass-api.de/api/interpreter']);
 primaryAvailable=true;
 events.length=0;
 assert.equal((await make().search({name:'Stony Ford'})).courses[0].id,'open-stony');
 assert.equal(events.length,1,'a healthy primary name search does not call another provider');
});

test('Golfbert directory keeps locality and verifies proximity against returned course coordinates', async () => {
 const request=[];
 const {load}=programVisualSource(390,844,undefined,{supabaseBoundary:{supabase:{functions:{
  invoke:async(endpoint,{body})=>{
   request.push({endpoint,body});
   return {data:{courses:[
    {id:1,label:'Local Golf',city:'Albany',state:'NY',zip:'12203',location:origin},
    {id:2,label:'Outside Radius Golf',city:'Albany',state:'NY',zip:'12203',location:{...origin,latitude:44}},
    {id:3,label:'Unknown Coordinates',city:'Albany',state:'NY',zip:'12203'},
    {id:4,label:'Out of State',city:'Albany',state:'OR',zip:'97321',location:origin},
   ]}};
  },
 }}}});
 const {searchGolfbertDirectory}=load('soulgolf/satellite/golfbertPreview.ts');
 assert.deepEqual((await searchGolfbertDirectory({city:'Albany',state:'NY',near:origin,radiusMiles:10})).map(row=>row.id),['golfbert-preview-1']);
 assert.equal(request[0].endpoint,'soulgolf-golfbert-preview');
 assert.deepEqual(request[0].body.near,origin);
 assert.equal(request[0].body.city,'Albany');
 assert.deepEqual((await searchGolfbertDirectory({city:'Albany',state:'NY'})).map(row=>row.id),
   ['golfbert-preview-1','golfbert-preview-2','golfbert-preview-3']);
});

test('mobile source manifest pins Session 4 commits and keeps licensed association policy unchanged',async()=>{
 const manifest=JSON.parse(await import('node:fs/promises').then(fs=>fs.readFile('soulgolf/courseExplorer/SOURCE_MANIFEST.json','utf8')));
 assert.deepEqual(manifest.upstreamCommits.map(item=>item.commit),[
  'a94860e1c1322c3b58091f81efe7f2eb204cb53f',
  '061993f06ea61245e12e9e88e41b0fcd973d13ef',
  '0d9f4b18ffeb9751c102d28fcf2c73b8e763a764',
  '2a471a311b26bd5af996cf2019be8e3193dc985a',
  '497109fafdabbbeb2cffdefb7f4ceef1dd310ca6'
 ]);
 assert.deepEqual(manifest.exports,['CourseThumbnail','HoleThumbnail','coursesWithinRadius','nearbyOriginChanged','validNearbyFix']);
 const associationSource=fs.readFileSync('soulgolf/completeCourse/session.ts');
 assert.equal(manifest.associationPolicy.associationSourceSHA256,createHash('sha256').update(associationSource).digest('hex'));
 assert.equal(manifest.associationPolicy.membershipRule,'reviewed-course-root-partial-scorecards-v3');
 assert.equal(manifest.associationPolicy.referenceCoordinatesAreNotTargets,true);
 assert.equal(manifest.associationPolicy.holeImagesRequireExplicitAssociation,true);
});
