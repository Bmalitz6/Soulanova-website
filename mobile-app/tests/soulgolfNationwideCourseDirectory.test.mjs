import test from 'node:test';
import assert from 'node:assert/strict';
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

test('course-name discovery stays on OpenGolf public search and OSM-only identities never imply an OpenGolf scorecard',async()=>{
 const hosts=[];const fetcher=async(url)=>{hosts.push(String(url));if(String(url).startsWith('https://api.opengolfapi.org/'))return response({total:1,courses:[openGolfCourse('og-name','Named Golf',321)]});throw Error('OSM should not be queried for name-only lookup');};const s=programVisualSource(390,844,undefined,{fetcher,timers:{setTimeout:(fn,ms)=>setTimeout(fn,ms)}}),{OpenGolfProvider}=s.load('soulgolf/canonical/src/data/openGolf.ts'),{CourseDirectoryProvider}=s.load('soulgolf/canonical/src/data/courseDirectory.ts'),p=new CourseDirectoryProvider(new OpenGolfProvider(fetcher),fetcher);
 const result=await p.search({name:'Named'});assert.equal(result.courses[0].id,'og-name');assert.equal(hosts.length,1);assert.equal(hosts[0].startsWith('https://api.opengolfapi.org/'),true);
 await assert.rejects(p.detail('osm:way/321'),/has no OpenGolfAPI scorecard/);assert.deepEqual(await p.holeFeatures('osm:way/321',1),[]);
});

test('mobile source manifest pins Session 4 commits and keeps licensed association policy unchanged',async()=>{
 const manifest=JSON.parse(await import('node:fs/promises').then(fs=>fs.readFile('soulgolf/courseExplorer/SOURCE_MANIFEST.json','utf8')));
 assert.deepEqual(manifest.upstreamCommits.map(item=>item.commit),[
  'a94860e1c1322c3b58091f81efe7f2eb204cb53f',
  '061993f06ea61245e12e9e88e41b0fcd973d13ef',
  '0d9f4b18ffeb9751c102d28fcf2c73b8e763a764'
 ]);
 assert.deepEqual(manifest.exports,['CourseThumbnail','HoleThumbnail']);
 assert.equal(manifest.associationPolicy.associationSourceSHA256,'1a62fe24684c66844fdc0b3e606699e0e804d7afae6b82294537df4360984ef5');
 assert.equal(manifest.associationPolicy.membershipRule,'reviewed-course-root-partial-scorecards-v3');
 assert.equal(manifest.associationPolicy.referenceCoordinatesAreNotTargets,true);
 assert.equal(manifest.associationPolicy.holeImagesRequireExplicitAssociation,true);
});
