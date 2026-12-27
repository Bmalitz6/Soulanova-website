import {productionOrigin,requireProductionMember} from '../_shared/production-member-access.mjs';

export const developmentOrigin='https://rhkaerduobytsmezllpe.supabase.co';
const courseId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const revision=/^[a-f0-9]{64}$/;
const isCourseId=value=>typeof value==='string'&&courseId.test(value);
const isRevision=value=>typeof value==='string'&&revision.test(value);
const packSchema='soulgolf-national-course-pack-v1';
const maxPackBytes=512000;
const textEncoder=new TextEncoder();
const isRecord=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const keysMatch=(value,keys)=>isRecord(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const identityKey=value=>value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const validIdentityLookup=input=>keysMatch(input,['action','name','city','state','postalCode'])&&
 typeof input.name==='string'&&/^[a-z0-9]{3,120}$/.test(input.name)&&
 typeof input.city==='string'&&/^[a-z0-9]{1,100}$/.test(input.city)&&
 typeof input.state==='string'&&/^[A-Z]{2}$/.test(input.state)&&
 typeof input.postalCode==='string'&&/^\d{5}$/.test(input.postalCode);
const safeSource=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!!url.hostname&&!url.username&&!url.password;}catch{return false;}};
const allowedOrigins=new Set(['https://www.soulanova.com','https://soulanova.com']);

const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',textEncoder.encode(value))),byte=>byte.toString(16).padStart(2,'0')).join('');
const sortedManifest=courses=>JSON.stringify(Object.fromEntries(Object.entries(courses).sort(([a],[b])=>a<b?-1:a>b?1:0)));

async function publisherAuthorized(supplied,expected){
 if(!supplied||!expected||supplied.length>256||expected.length<43)return false;
 const a=await hash(supplied),b=await hash(expected);
 let difference=0;
 for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);
 return difference===0;
}

async function readJson(request,limit){
 if(Number(request.headers.get('content-length'))>limit||!request.body)throw Error('REQUEST_SIZE');
 const stream=request.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let text='',length=0;
 try{
  while(true){
   const {value,done}=await stream.read();if(done)break;
   length+=value.byteLength;if(length>limit){await stream.cancel();throw Error('REQUEST_SIZE');}
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }finally{stream.releaseLock();}
}

/** The publish boundary accepts only the independent course-pack representation. */
function independentPack(pack,id,rev){
 if(!keysMatch(pack,['schema','identity','geometry','scorecardStatus','scorecard','revision'])||pack.schema!==packSchema||pack.revision!==rev)return false;
 const identity=pack.identity,geometry=pack.geometry;
 if(identity?.publicCourseId!==id||identity?.countryCode!=='US'||![9,18].includes(identity?.physicalHoles)||
   !keysMatch(geometry,['license','attribution','sourceURL','sources','holes'])||geometry.license!=='ODbL-1.0'||
   geometry.sourceURL!=='https://www.openstreetmap.org/copyright'||!isRecord(geometry.sources)||
   !Object.values(geometry.sources).every(source=>keysMatch(source,['url','date','sha256','attribution'])&&safeSource(source.url)&&
     typeof source.attribution==='string'&&source.attribution.startsWith('ODbL-1.0'))||
   !Array.isArray(geometry.holes)||geometry.holes.length!==identity.physicalHoles||
   !geometry.holes.every((hole,index)=>keysMatch(hole,['number','osmRoute','path','green','routeSourceId','greenSourceId'])&&
     hole.number===index+1&&Object.hasOwn(geometry.sources,hole.routeSourceId)&&Object.hasOwn(geometry.sources,hole.greenSourceId)))return false;
 if(pack.scorecardStatus==='published')return keysMatch(pack.scorecard,['provider','id','sourceURL','attribution','documentDate','tees'])&&
   pack.scorecard.provider==='ClubScorecard'&&pack.scorecard.id===id&&safeSource(pack.scorecard.sourceURL)&&Array.isArray(pack.scorecard.tees);
 return ['missing','review-needed'].includes(pack.scorecardStatus)&&pack.scorecard===null;
}

async function validatedBatch(packs){
 if(!Array.isArray(packs)||packs.length<1||packs.length>20)return null;
 for(const entry of packs){
  if(!keysMatch(entry,['courseId','revision','sha256','payload'])||!isCourseId(entry.courseId)||!isRevision(entry.revision)||
    !isRevision(entry.sha256)||typeof entry.payload!=='string'||textEncoder.encode(entry.payload).length>maxPackBytes||
    await hash(entry.payload)!==entry.sha256)return null;
  let pack;try{pack=JSON.parse(entry.payload);}catch{return null;}
  if(!independentPack(pack,entry.courseId,entry.revision))return null;
 }
 return packs;
}

function makeReply(request){
 const origin=request.headers.get('origin');
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','vary':'Origin'};
 if(allowedOrigins.has(origin))headers['access-control-allow-origin']=origin;
 return (status,body,raw=false)=>new Response(raw?body:JSON.stringify(body),{status,headers});
}

export function developmentCatalogueStore({origin,serviceRoleKey,fetcher=fetch}){
 if(origin!==developmentOrigin||!serviceRoleKey)return null;
 async function rpc(name,body){
  const response=await fetcher(origin+'/rest/v1/rpc/'+name,{method:'POST',headers:{
   apikey:serviceRoleKey,authorization:'Bearer '+serviceRoleKey,'content-type':'application/json',accept:'application/json'},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok){const error=Error('CATALOGUE_STORE_FAILED');error.status=response.status;throw error;}
  return response.json();
 }
 return {
  status:()=>rpc('soulgolf_v2_catalogue_status',{}),
  stage:packs=>rpc('soulgolf_v2_stage_course_packs',{p_packs:packs}),
  publish:(expected,rev,courses)=>rpc('soulgolf_v2_publish_catalogue',{p_expected:expected,p_revision:rev,p_courses:courses}),
  read:(id,rev)=>rpc('soulgolf_v2_read_course',{p_course_id:id,p_revision:rev??null}),
  readByIdentity:({name,city,state,postalCode})=>rpc('soulgolf_v2_read_course_by_identity',{
   p_name:name,p_city:city,p_state:state,p_postal_code:postalCode,
  }),
 };
}

export function createNationalDeliveryHandler({origin,publisherToken,productionPublicKey,store,fetcher=fetch}){
 return async request=>{
  const reply=makeReply(request),requestOrigin=request.headers.get('origin');
  if(requestOrigin&&!allowedOrigins.has(requestOrigin))return reply(403,{error:'ORIGIN_NOT_ALLOWED'});
  if(request.method==='OPTIONS'&&allowedOrigins.has(requestOrigin))return new Response(null,{status:204,headers:{
   'access-control-allow-origin':requestOrigin,'access-control-allow-methods':'POST, OPTIONS',
   'access-control-allow-headers':'authorization, apikey, content-type','vary':'Origin'}});
  if(request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'});
  if(origin!==developmentOrigin||!publisherToken||!productionPublicKey||!store)return reply(503,{error:'CATALOGUE_UNAVAILABLE'});
  const credential=request.headers.get('x-soulgolf-publisher-token');
  if(credential!==null){
   if(!await publisherAuthorized(credential,publisherToken))return reply(401,{error:'PUBLISHER_AUTH_REQUIRED'});
   let input;try{input=await readJson(request,6_000_000);}catch{return reply(400,{error:'INVALID_PUBLISH_REQUEST'});}
   try{
    if(input?.action==='status')return reply(200,await store.status());
    if(input?.action==='stage'){
     const packs=await validatedBatch(input.packs);if(!packs)return reply(400,{error:'INVALID_PACK_BATCH'});
     return reply(200,await store.stage(packs));
    }
    if(input?.action==='publish'){
     const {courses,expectedRevision,revision:next}=input;
     if(!isRevision(expectedRevision)||!isRevision(next)||!isRecord(courses)||
       Object.keys(courses).length<1||Object.keys(courses).length>50000||
       !Object.entries(courses).every(([id,rev])=>isCourseId(id)&&isRevision(rev))||
       await hash(sortedManifest(courses))!==next)return reply(400,{error:'INVALID_CATALOGUE'});
     const result=await store.publish(expectedRevision,next,courses);
     return reply(result?.result==='conflict'?409:200,result);
    }
    return reply(400,{error:'INVALID_PUBLISH_ACTION'});
   }catch(error){return reply(error?.status===409?409:503,{error:'CATALOGUE_WRITE_FAILED'});}
  }

  const member=await requireProductionMember(request,{origin:productionOrigin,publishableKey:productionPublicKey,fetcher});
  if(member.status!==200)return reply(member.status,{error:member.code});
  let input;try{input=await readJson(request,1024);}catch{return reply(400,{error:'INVALID_COURSE_REQUEST'});}
  const byIdentity=input?.action==='match-course';
  if(byIdentity?!validIdentityLookup(input):input?.action!=='course'||!isCourseId(input.publicCourseId)||
    (input.revision!==undefined&&!isRevision(input.revision)))return reply(400,{error:'INVALID_COURSE_REQUEST'});
  try{
   const body=byIdentity?await store.readByIdentity(input):await store.read(input.publicCourseId,input.revision);
   if(body===null)return reply(404,{error:'COURSE_UNAVAILABLE'});
   if(typeof body!=='string'||textEncoder.encode(body).length>maxPackBytes)return reply(503,{error:'COURSE_DATA_UNAVAILABLE'});
   const pack=JSON.parse(body);
   const id=byIdentity?pack.identity?.publicCourseId:input.publicCourseId;
   if(!isCourseId(id)||!isRevision(pack.revision)||!independentPack(pack,id,pack.revision)||
      (input.revision!==undefined&&pack.revision!==input.revision))return reply(503,{error:'COURSE_DATA_UNAVAILABLE'});
   if(byIdentity){
    const {name,city,state,postalCode}=pack.identity;
    if(identityKey(name)!==input.name||identityKey(city)!==input.city||state!==input.state||
      postalCode.slice(0,5)!==input.postalCode)return reply(404,{error:'COURSE_UNAVAILABLE'});
   }
   return reply(200,body,true);
  }catch{return reply(503,{error:'COURSE_DATA_UNAVAILABLE'});}
 };
}
