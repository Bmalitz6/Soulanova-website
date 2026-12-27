import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {createNationalDeliveryHandler,developmentOrigin} from '../supabase/functions/soulgolf-national-v2/handler.mjs';
import {productionOrigin} from '../supabase/functions/_shared/production-member-access.mjs';

const memberId='12345678-1234-4234-8234-123456789abc';
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const rev='a'.repeat(64),old='0'.repeat(64),publisher='p'.repeat(64);
const sha=value=>createHash('sha256').update(value).digest('hex');
const makePack=()=>({schema:'soulgolf-national-course-pack-v1',revision:rev,
 identity:{publicCourseId:id,countryCode:'US',physicalHoles:9,name:'River Bend Golf Club',city:'Fixture City',state:'NY',postalCode:'12603'},geometry:{license:'ODbL-1.0',attribution:'OpenStreetMap',
  sourceURL:'https://www.openstreetmap.org/copyright',sources:{map:{url:'https://www.openstreetmap.org/copyright',date:null,sha256:null,attribution:'ODbL-1.0'}},
  holes:Array.from({length:9},(_,i)=>({number:i+1,osmRoute:'way/'+(i+1),path:[],green:{},routeSourceId:'map',greenSourceId:'map'}))},scorecardStatus:'missing',scorecard:null});
const body=JSON.stringify(makePack());
const packRow={courseId:id,revision:rev,sha256:sha(body),payload:body};
const endpoint=developmentOrigin+'/functions/v1/soulgolf-national-v2';
const request=(payload,headers={})=>new Request(endpoint,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(payload)});
const signed={authorization:'Bearer production-user-session'};
const writer={'x-soulgolf-publisher-token':publisher};

function fixture({entitled=true,session=true,read=body,result='published'}={}){
 const calls=[];
 const store={status:async()=>{calls.push('status');return {revision:old,courses:{}};},stage:async packs=>{
  calls.push(['stage',packs]);return {staged:packs.length};},publish:async(expected,next,courses)=>{calls.push(['publish',expected,next,courses]);return {result,revision:next};},
  read:async(course,requested)=>{calls.push(['read',course,requested]);return read;},
  readByIdentity:async(identity)=>{calls.push(['match',identity]);return read;}};
 const fetcher=async(url,init)=>{
  assert.ok(url.startsWith(productionOrigin+'/'));assert.equal(init.headers.authorization,signed.authorization);
  if(url.endsWith('/auth/v1/user'))return session?Response.json({id:memberId,is_anonymous:false}):new Response(null,{status:401});
  assert.ok(url.endsWith('/rest/v1/rpc/soulanova_get_my_all_access'));
  return Response.json({schemaVersion:1,memberId,entitlementKey:'soulanova_all_access',active:entitled,accessUntil:new Date(Date.now()+60000).toISOString()});
 };
 return {calls,handler:createNationalDeliveryHandler({origin:developmentOrigin,publisherToken:publisher,productionPublicKey:'public-key',store,fetcher})};
}

test('a verified active Production member receives only an exact published course pack',async()=>{
 const {handler,calls}=fixture();
 const response=await handler(request({action:'course',publicCourseId:id,revision:rev},signed));
 assert.equal(response.status,200);assert.equal(await response.text(),body);
 assert.equal(response.headers.get('cache-control'),'private, no-store');assert.deepEqual(calls,[['read',id,rev]]);
});

test('the geometry lookup requires member access and matching name, locality and ZIP',async()=>{
 const query={action:'match-course',name:'riverbendgolfclub',city:'fixturecity',state:'NY',postalCode:'12603'};
 const {handler,calls}=fixture();
 assert.equal((await handler(request(query))).status,401);
 assert.equal((await handler(request({...query,postalCode:''},signed))).status,400);
 assert.deepEqual(calls,[]);
 const response=await handler(request(query,signed));
 assert.equal(response.status,200);
 assert.equal(await response.text(),body);
 assert.deepEqual(calls,[['match',query]]);
 assert.equal((await handler(request({...query,postalCode:'12601'},signed))).status,404);
 assert.equal((await fixture({read:null}).handler(request(query,signed))).status,404);
});

test('anonymous, unpaid, invalid sessions and member publication requests cannot read or write private data',async()=>{
 for(const [opts,headers,expected] of [[{}, {},401],[{entitled:false},signed,403],[{session:false},signed,401]]){
  const {handler,calls}=fixture(opts);
  assert.equal((await handler(request({action:'course',publicCourseId:id},headers))).status,expected);
  assert.deepEqual(calls,[]);
 }
 const {handler,calls}=fixture();
 assert.equal((await handler(request({action:'status'},signed))).status,400);
 assert.equal((await handler(request({action:'stage',packs:[packRow]},{'x-soulgolf-publisher-token':'incorrect'}))).status,401);
 assert.deepEqual(calls,[]);
});

test('the publisher stages immutable exact bytes, and a complete revision has a deterministic publication hash',async()=>{
 const {handler,calls}=fixture();
 const response=await handler(request({action:'stage',packs:[packRow]},writer));
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{staged:1});
 for(const invalid of [{...packRow,sha256:'b'.repeat(64)},{...packRow,courseId:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'}]){
  assert.equal((await handler(request({action:'stage',packs:[invalid]},writer))).status,400);
 }
 const altered=JSON.stringify({...makePack(),geometry:{...makePack().geometry,license:'GolfCore'}});
 assert.equal((await handler(request({action:'stage',packs:[{...packRow,payload:altered,sha256:sha(altered)}]},writer))).status,400);
 const courses={[id]:rev},next=sha(JSON.stringify(courses));
 assert.equal((await handler(request({action:'publish',expectedRevision:old,revision:next,courses},writer))).status,200);
 assert.equal((await handler(request({action:'publish',expectedRevision:old,revision:rev,courses},writer))).status,400);
 assert.deepEqual(calls,[['stage',[packRow]],['publish',old,next,courses]]);
 const conflict=fixture({result:'conflict'});
 assert.equal((await conflict.handler(request({action:'publish',expectedRevision:old,revision:next,courses},writer))).status,409);
});

test('an unavailable layout is a 404, and a mismatched returned reference is contained',async()=>{
 assert.equal((await fixture({read:null}).handler(request({action:'course',publicCourseId:id},signed))).status,404);
 assert.equal((await fixture().handler(request({action:'course',publicCourseId:id,revision:'b'.repeat(64)},signed))).status,503);
 assert.equal((await fixture().handler(request({action:'course',publicCourseId:[id]},signed))).status,400);
});
