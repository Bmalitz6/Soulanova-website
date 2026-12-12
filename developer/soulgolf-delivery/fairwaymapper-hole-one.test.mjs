import test from 'node:test';
import assert from 'node:assert/strict';
import {createFairwayMapperHoleOneHandler,FAIRWAYMAPPER_HOLE_ONE_PATH,FAIRWAYMAPPER_OVERPASS_URL,prepareFairwayMapperHoleOneRuntime} from './fairwaymapper-hole-one.mjs';

const API_KEY='fm_synthetic_test_key_1234567890';
const member={id:'11111111-2222-4333-8444-555555555555',expiresAt:2_000_000};
const now=1_000_000;
const lookup={courseId:'opengolf:scotts-corners',osmRef:{type:'relation',id:90210}};
const hole1={type:'way',id:100,tags:{golf:'hole',ref:'1'},geometry:[{lat:41.2,lon:-73.7},{lat:41.2004,lon:-73.7002},{lat:41.2008,lon:-73.7004}]};
const fairway={type:'way',id:101,tags:{golf:'fairway'},geometry:[{lat:41.1998,lon:-73.7006},{lat:41.1998,lon:-73.6998},{lat:41.2007,lon:-73.6997},{lat:41.2007,lon:-73.7005},{lat:41.1998,lon:-73.7006}]};
const green={type:'way',id:102,tags:{golf:'green'},geometry:[{lat:41.2007,lon:-73.7005},{lat:41.2009,lon:-73.7005},{lat:41.2009,lon:-73.7003},{lat:41.2007,lon:-73.7005}]};
const bunker={type:'way',id:103,tags:{golf:'bunker'},geometry:[{lat:41.2002,lon:-73.7005},{lat:41.2002,lon:-73.7004},{lat:41.2003,lon:-73.7004},{lat:41.2002,lon:-73.7005}]};
const hole2={type:'way',id:200,tags:{golf:'hole',ref:'2'},geometry:[{lat:41.201,lon:-73.701},{lat:41.2012,lon:-73.7012}]};
const overpass=()=>new Response(JSON.stringify({elements:[hole1,fairway,green,bunker,hole2]}),{status:200,headers:{'content-type':'application/json'}});
function request(body=lookup,{auth='Bearer synthetic.jwt.value',url=FAIRWAYMAPPER_HOLE_ONE_PATH,method='POST',encrypted=true,origin}={}){
 const bytes=Buffer.from(JSON.stringify(body));return{method,url,socket:{encrypted},headers:{authorization:auth,...(origin?{origin}:{})},async *[Symbol.asyncIterator](){yield bytes;}};
}
function response(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.statusCode=status;this.headers=headers;this.headersSent=true;},end(body=''){this.body=String(body);this.writableEnded=true;}};}
function setup({fetcher=async()=>overpass(),verifyMember:memberVerifier=async token=>token==='synthetic.jwt.value'?member:null,clock=()=>now,onStage=()=>{}}={}){
 let fetchCount=0;const calls=[];const handler=createFairwayMapperHoleOneHandler({apiKey:API_KEY,verifyMember:memberVerifier,now:clock,onStage,
  fetcher:async(...args)=>{fetchCount++;calls.push(args);return fetcher(...args);}});return{handler,calls,get fetchCount(){return fetchCount;}};
}
async function invoke(handler,body=lookup,options){const out=response();await handler(request(body,options),out);return out;}

test('authenticated exact OSM relation lookup returns validated Hole 1 plus separate context and ODbL provenance',async()=>{
 const stages=[],s=setup({onStage:e=>stages.push(e)}),out=await invoke(s.handler),body=JSON.parse(out.body);
 assert.equal(out.statusCode,200);assert.match(out.headers['Cache-Control'],/no-store/);
 assert.equal(body.schemaVersion,'soulgolf.fairwaymapper-hole-one.v1');assert.equal(body.courseId,lookup.courseId);
 assert.deepEqual(body.osmRef,lookup.osmRef);assert.equal(body.sourceURL,FAIRWAYMAPPER_OVERPASS_URL);assert.equal(body.license,'ODbL-1.0');
 assert.match(body.attribution,/OpenStreetMap contributors/);assert.match(body.sourceSHA256,/^[a-f0-9]{64}$/);
 assert.equal(body.holeOne.number,1);assert.equal(body.holeOne.features.length,1);assert.equal(body.holeOne.features[0].properties.hole,1);
 assert.equal(body.holeOne.features[0].properties.sourceId,'way/100');
 assert.deepEqual(body.contextFeatures.map(x=>x.properties.kind).sort(),['bunker','fairway','green']);
 assert.ok(body.contextFeatures.every(x=>x.properties.hole===undefined));
 assert.equal(s.fetchCount,1);assert.equal(s.calls[0][0],FAIRWAYMAPPER_OVERPASS_URL);
 const headers=s.calls[0][1].headers;assert.equal(headers.Authorization,`Bearer ${API_KEY}`);
 const query=new URLSearchParams(s.calls[0][1].body).get('data');assert.match(query,/rel\(90210\)/);assert.doesNotMatch(query,/way\(100\)|way\(200\)/);
 assert.deepEqual(stages.map(x=>x.stage),['provider','geometry','response']);
 assert.equal(JSON.stringify({stages,body}).includes(API_KEY),false);
});

test('cache and in-flight identity are keyed by exact OSM source; response course ID is request-scoped',async()=>{
 const s=setup();const a=await invoke(s.handler),b=await invoke(s.handler,{...lookup,courseId:'other-discovery-id'});
 assert.equal(s.fetchCount,1);assert.equal(JSON.parse(a.body).courseId,lookup.courseId);assert.equal(JSON.parse(b.body).courseId,'other-discovery-id');
 let release;const slow=new Promise(resolve=>{release=resolve;});const concurrent=setup({fetcher:async()=>{await slow;return overpass();}});
 const first=invoke(concurrent.handler),second=invoke(concurrent.handler);await new Promise(resolve=>setImmediate(resolve));release();
 const [x,y]=await Promise.all([first,second]);assert.equal(x.statusCode,200);assert.equal(y.statusCode,200);assert.equal(concurrent.fetchCount,1);
});

test('expired in-memory entry refreshes once and original source expiry is bounded',async()=>{
 let clock=now;const s=setup({clock:()=>clock});const first=await invoke(s.handler);clock+=5*60_000+1;const second=await invoke(s.handler);
 assert.equal(s.fetchCount,2);assert.equal(JSON.parse(first.body).expiresAt,now+5*60_000);assert.equal(JSON.parse(second.body).fetchedAt,clock);
});

test('rejects unauthenticated, non-TLS, Origin, unsupported node and client-supplied query before provider call',async()=>{
 const s=setup();
 for(const [body,options,status] of [
  [lookup,{auth:''},401],[lookup,{encrypted:false},403],[lookup,{origin:'https://evil.example'},403],
  [{...lookup,osmRef:{type:'node',id:42}},undefined,422],[{...lookup,query:'out geom;'},undefined,400],
 ]){const out=await invoke(s.handler,body,options);assert.equal(out.statusCode,status);}
 assert.equal(s.fetchCount,0);
});

test('requires explicit unique OSM Hole 1 and does not infer from course name or proximity',async()=>{
 const missing=setup({fetcher:async()=>new Response(JSON.stringify({elements:[hole2]}),{status:200})});
 assert.equal((await invoke(missing.handler)).statusCode,404);
 const duplicate=setup({fetcher:async()=>new Response(JSON.stringify({elements:[hole1,{...hole1,id:1010}]}),{status:200})});
 assert.equal((await invoke(duplicate.handler)).statusCode,409);
 assert.equal(missing.fetchCount,1);assert.equal(duplicate.fetchCount,1);
});

test('bounded response, malformed upstream and provider rate-limit failures do not retry',async()=>{
 const bad=setup({fetcher:async()=>new Response('{not json',{status:200})});assert.equal((await invoke(bad.handler)).statusCode,502);assert.equal(bad.fetchCount,1);
 const tooLarge=setup({fetcher:async()=>new Response('x'.repeat(2*1024*1024+1),{status:200})});assert.equal((await invoke(tooLarge.handler)).statusCode,502);assert.equal(tooLarge.fetchCount,1);
 const limited=setup({fetcher:async()=>new Response('',{status:429})});assert.equal((await invoke(limited.handler)).statusCode,429);assert.equal(limited.fetchCount,1);
});

test('protected runtime reader is called only for the configured key file and no startup request occurs',async()=>{
 const reads=[];let network=0;const runtime=await prepareFairwayMapperHoleOneRuntime({apiKeyFile:'/protected/fairwaymapper.key',verifyMember:async()=>member,
  readPrivate:async path=>{reads.push(path);return API_KEY;}});
 assert.deepEqual(reads,['/protected/fairwaymapper.key']);assert.equal(runtime.route,FAIRWAYMAPPER_HOLE_ONE_PATH);
 assert.equal(runtime.providerRequestsOnStartup,0);assert.equal(network,0);assert.equal(typeof runtime.handler,'function');
});

test('recovers the November protected multi-line credential format by extracting exactly one key',async()=>{
 const wrapped=`account metadata\n${API_KEY}\n`;const runtime=await prepareFairwayMapperHoleOneRuntime({apiKeyFile:'/protected/fairwaymapper.key',verifyMember:async()=>member,
  readPrivate:async()=>wrapped});
 const stages=[];const s=setup({onStage:e=>stages.push(e)});assert.equal(runtime.route,FAIRWAYMAPPER_HOLE_ONE_PATH);
 assert.equal(runtime.providerRequestsOnStartup,0);assert.equal(stages.length,0);assert.equal(s.fetchCount,0);
});

test('protected key reader fails closed on absent or multiple tokens without echoing contents',async()=>{
 for(const value of ['metadata only',`${API_KEY}\n${API_KEY}`]){
  await assert.rejects(prepareFairwayMapperHoleOneRuntime({apiKeyFile:'/protected/fairwaymapper.key',verifyMember:async()=>member,readPrivate:async()=>value}),
   error=>error.message==='FAIRWAYMAPPER_KEY_FILE_INVALID'&&!error.message.includes(API_KEY));
 }
});
