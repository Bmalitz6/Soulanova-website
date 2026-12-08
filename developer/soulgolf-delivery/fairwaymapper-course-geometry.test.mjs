import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,X509Certificate} from 'node:crypto';
import {signedMetadata} from '../session5/development-enrollment-v2.mjs';
import { FAIRWAYMAPPER_COURSE_GEOMETRY_PATH, createFairwayMapperCourseGeometryHandler, prepareFairwayMapperCourseGeometryRuntime } from './fairwaymapper-course-geometry.mjs';

const now = 1_800_000_000_000;
const member='11111111-1111-4111-8111-111111111111';
const lookup = { courseId: 'stracka:MONROE-NY-SYNTHETIC', osmRef: { type: 'way', id: 9001 } };
const directory = { schema: 'soulgolf.osm-course-directory.v1', license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors · via FairwayMapper', sourceURL: 'https://api.fairwaymapper.com/api/interpreter',
  sourceResponseSHA256: 'a'.repeat(64), fetchedAt: '2026-12-01T00:00:00Z', osmTimestamp: '2026-12-01T00:00:00Z',
  courses: [{ osmType: 'way', osmId: 9001, name: 'Monroe Country Club', latitude: 41.315, longitude: -74.182, city: 'Monroe', state: 'NY' }] };
const upstream = () => new Response(JSON.stringify({ osm3s: { timestamp_osm_base: '2026-12-01T00:00:00Z' }, elements: [
  { type: 'way', id: 9001, tags: { leisure: 'golf_course', name: 'Monroe Country Club' }, geometry: [{ lon: -74.18, lat: 41.31 }, { lon: -74.18, lat: 41.32 }, { lon: -74.19, lat: 41.32 }, { lon: -74.18, lat: 41.31 }] },
  { type: 'way', id: 9002, tags: { golf: 'hole', ref: '1' }, geometry: [{ lon: -74.18, lat: 41.31 }, { lon: -74.181, lat: 41.311 }] },
] }), { status: 200, headers: { 'content-type': 'application/json' } });
function request() {
  const req = Readable.from([JSON.stringify(lookup)]);
  req.method = 'POST'; req.url = FAIRWAYMAPPER_COURSE_GEOMETRY_PATH;
  req.headers = { authorization: 'Bearer synthetic.jwt' }; req.socket = { encrypted: true };
  return req;
}
function response() {
  return { statusCode: 0, headers: {}, body: '', writeHead(status, headers) { this.statusCode = status; this.headers = headers; },
    end(body) { this.body = body; this.writableEnded = true; } };
}
function handler({ cacheStore, fetcher }) {
  return createFairwayMapperCourseGeometryHandler({ apiKey: 'fm_SYNTHETIC_KEY_12345', directory, cacheStore,
    fetcher, now: () => now, verifyMember: async token => token === 'synthetic.jwt' ?
      { id: '11111111-1111-4111-8111-111111111111', expiresAt: now + 60_000 } : null });
}
async function signedDiscovery(t,course){
 const dir=await mkdtemp(join(tmpdir(),'fairwaymapper-discovery-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const keyPath=join(dir,'ca.key'),certPath=join(dir,'ca.crt');
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',keyPath],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',keyPath,'-out',certPath,'-days','1','-sha256','-subj','/CN=SYNTHETIC-DYNAMIC-COURSE-CA'],{stdio:'ignore'});
 const key=await readFile(keyPath),ca=new X509Certificate(await readFile(certPath)).raw;
 const query={name:course.name,city:course.city,regionCode:course.regionCode,countryCode:course.countryCode,postalCode:course.postalCode};
 const hash=value=>createHash('sha256').update(Buffer.from(JSON.stringify(value))).digest('hex');
 const payload={schemaVersion:'soulgolf.member-course-discovery.v2',environment:'development',projectRef:'rhkaerduobytsmezllpe',memberId:member,
  query,querySHA256:hash(query),providerResponseSHA256:'a'.repeat(64),candidates:[{publicId:course.publicId,name:course.name,city:course.city,regionCode:course.regionCode,countryCode:course.countryCode,postalCode:course.postalCode}],
  suggestedPublicId:course.publicId,issuedAt:now,expiresAt:now+60_000};
 return{ca,receipt:signedMetadata(payload,key)};
}
function dynamicRequest(courseId,discoveryReceipt){const req=Readable.from([JSON.stringify({courseId,discoveryReceipt})]);req.method='POST';req.url=FAIRWAYMAPPER_COURSE_GEOMETRY_PATH;req.headers={authorization:'Bearer synthetic.jwt'};req.socket={encrypted:true};return req;}

test('geometry response is successful only after durable cache population and later handler reads cache', async () => {
  const records = new Map(); let fetchCount = 0, writeCount = 0;
  const cacheStore = { read: async ref => records.get(`${ref.type}:${ref.id}`) ?? null,
    write: async (ref, value) => { writeCount++; records.set(`${ref.type}:${ref.id}`, value); }, list: async () => [...records.values()] };
  const fetcher = async () => { fetchCount++; return upstream(); };
  const first = response(); await handler({ cacheStore, fetcher })(request(), first);
  assert.equal(first.statusCode, 200); assert.equal(writeCount, 1); assert.equal(fetchCount, 1);
  const second = response(); await handler({ cacheStore, fetcher })(request(), second);
  assert.equal(second.statusCode, 200); assert.equal(writeCount, 1); assert.equal(fetchCount, 1);
  assert.equal(JSON.parse(second.body).courseName, 'Monroe Country Club');
});

test('geometry cache write failure is explicit and never reported as successful cached delivery', async () => {
  let fetchCount = 0;
  const cacheStore = { read: async () => null, write: async () => { throw Error('disk denied'); }, list: async () => [] };
  const res = response(); await handler({ cacheStore, fetcher: async () => { fetchCount++; return upstream(); } })(request(), res);
  assert.equal(fetchCount, 1); assert.equal(res.statusCode, 503);
  assert.equal(JSON.parse(res.body).error, 'GEOMETRY_CACHE_WRITE_FAILED');
});

test('two unrelated previously uncached courses resolve from signed discovery without static OSM allowlists',async t=>{
 const samples=[
  {publicId:'PROVIDER-COURSE-A',name:'North Ridge Golf Club',city:'Sampletown',regionCode:'NY',countryCode:'US',postalCode:'10001',osmId:99001},
  {publicId:'PROVIDER-COURSE-B',name:'Riverbend Links',city:'Elsewhere',regionCode:'NJ',countryCode:'US',postalCode:'07001',osmId:88002},
 ];
 const records=new Map(),cacheStore={read:async ref=>records.get(`${ref.type}:${ref.id}`)??null,write:async(ref,value)=>records.set(`${ref.type}:${ref.id}`,value),list:async()=>[...records.values()]};
 for(const course of samples){
  const trust=await signedDiscovery(t,course),queries=[],stages=[],diagnostics=[];
  const fetcher=async(_url,options)=>{const q=new URLSearchParams(options.body).get('data');queries.push(q);
   const root={type:'way',id:course.osmId,tags:{golf:'course',name:course.name,'addr:city':course.city,'addr:state':course.regionCode,'addr:country':course.countryCode,'addr:postcode':course.postalCode}};
   if(q.includes('out center tags'))return new Response(JSON.stringify({elements:[root]}),{status:200});
   return new Response(JSON.stringify({osm3s:{timestamp_osm_base:'2026-12-01T00:00:00Z'},elements:[{...root,geometry:[{lon:-74.18,lat:41.31},{lon:-74.18,lat:41.32},{lon:-74.19,lat:41.32},{lon:-74.18,lat:41.31}]},{type:'way',id:course.osmId+1,tags:{golf:'hole',ref:'1'},geometry:[{lon:-74.18,lat:41.31},{lon:-74.181,lat:41.311}]}]}),{status:200});
  };
  const h=createFairwayMapperCourseGeometryHandler({apiKey:'fm_SYNTHETIC_KEY_12345',verifyMember:async()=>({id:member,expiresAt:now+60_000}),pinnedCA:trust.ca,directory:null,cacheStore,fetcher,now:()=>now,onStage:value=>stages.push(value),onDiagnostic:value=>diagnostics.push(value)});
  const res=response(),req=dynamicRequest(course.publicId,trust.receipt),attemptId='dbe48bbc-181a-42a9-9e24-8bdcf30d0f56';
  req.headers['x-soulgolf-geometry-attempt']=attemptId;
  await h(req,res);
  assert.deepEqual(diagnostics,[{attemptId,stage:'response',httpStatus:200,code:'GEOMETRY_RESPONSE_SENT',identityMatched:true,holeOneMapping:'unique'}]);
  assert.equal(res.statusCode,200,JSON.stringify({body:res.body,stages}));assert.equal(JSON.parse(res.body).courseId,course.publicId);
  assert.equal(JSON.parse(res.body).courseName,course.name);assert.equal(JSON.parse(res.body).osmRef.id,course.osmId);
  assert.equal(queries.length,2);assert.equal(records.size,samples.indexOf(course)+1);
 }
});

test('runtime remains usable for signed dynamic courses when legacy static directory is absent or changed',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'fairwaymapper-runtime-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const trust=await signedDiscovery(t,{publicId:'ANY-COURSE',name:'Any Golf Club',city:'Sampletown',regionCode:'NY',countryCode:'US',postalCode:'10001'});
 const apiKeyFile=join(dir,'fairwaymapper.key'),directoryFile=join(dir,'stale-directory.json');
 await writeFile(apiKeyFile,'fm_SYNTHETIC_KEY_12345\n',{mode:0o600});await writeFile(directoryFile,'{}\n',{mode:0o600});await mkdir(join(dir,'cache'),{mode:0o700});
 const runtime=await prepareFairwayMapperCourseGeometryRuntime({apiKeyFile,verifyMember:async()=>({id:member,expiresAt:now+60_000}),directoryFile,
  cacheDirectory:join(dir,'fairwaymapper-cache'),readPrivate:async path=>readFile(path),pinnedCA:trust.ca});
 assert.equal(runtime.directoryCourseCount,0);assert.equal(runtime.dynamicDiscoveryEnabled,true);assert.equal(typeof runtime.handler,'function');
});

test('dynamic OSM resolution rejects ambiguous identity, cross-member receipt and client asserted OSM fields',async t=>{
 const course={publicId:'PROVIDER-COURSE-C',name:'Same Name Golf',city:'Sampletown',regionCode:'NY',countryCode:'US',postalCode:'10001',osmId:77701};
 const trust=await signedDiscovery(t,course),cacheStore={read:async()=>null,write:async()=>{},list:async()=>[]};
 const make=(fetcher,verifyMember=async()=>({id:member,expiresAt:now+60_000}))=>createFairwayMapperCourseGeometryHandler({apiKey:'fm_SYNTHETIC_KEY_12345',verifyMember,pinnedCA:trust.ca,directory,cacheStore,fetcher,now:()=>now});
 const root=id=>({type:'way',id,tags:{golf:'course',name:course.name,'addr:city':course.city,'addr:state':course.regionCode,'addr:country':course.countryCode,'addr:postcode':course.postalCode}});
 let res=response();await make(async()=>new Response(JSON.stringify({elements:[root(77701),root(77702)]}),{status:200}))(dynamicRequest(course.publicId,trust.receipt),res);
 assert.equal(res.statusCode,409);assert.equal(JSON.parse(res.body).error,'OSM_IDENTITY_AMBIGUOUS');
 res=response();await make(async()=>{throw Error('must not fetch');},async()=>({id:'22222222-2222-4222-8222-222222222222',expiresAt:now+60_000}))(dynamicRequest(course.publicId,trust.receipt),res);
 assert.equal(res.statusCode,403);assert.equal(JSON.parse(res.body).error,'COURSE_DISCOVERY_RECEIPT_INVALID');
 res=response();await make(async()=>new Response(JSON.stringify({elements:[{...root(77701),tags:{...root(77701).tags,'addr:city':'Different City'}}]}),{status:200}))(dynamicRequest(course.publicId,trust.receipt),res);
 assert.equal(res.statusCode,404);assert.equal(JSON.parse(res.body).error,'OSM_IDENTITY_NOT_FOUND');
 const forged=Readable.from([JSON.stringify({courseId:course.publicId,osmRef:{type:'way',id:77701}})]);forged.method='POST';forged.url=FAIRWAYMAPPER_COURSE_GEOMETRY_PATH;forged.headers={authorization:'Bearer synthetic.jwt'};forged.socket={encrypted:true};
 res=response();await make(async()=>{throw Error('must not fetch');})(forged,res);assert.equal(res.statusCode,404);
});
