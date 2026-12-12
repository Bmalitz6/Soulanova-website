import {createHash} from 'node:crypto';

export const FAIRWAYMAPPER_HOLE_ONE_PATH='/session5/fairwaymapper/hole-one';
export const FAIRWAYMAPPER_OVERPASS_URL='https://api.fairwaymapper.com/api/interpreter';
export const FAIRWAYMAPPER_HOLE_ONE_SCHEMA='soulgolf.fairwaymapper-hole-one.v1';
const LICENSE='ODbL-1.0';
const ATTRIBUTION='© OpenStreetMap contributors · via FairwayMapper';
const SOURCE='FairwayMapper / OpenStreetMap';
const TTL=5*60_000, MAX_CACHE=96, MAX_REQUEST=2048, MAX_UPSTREAM=2*1024*1024;
const MAX_ELEMENTS=1600, MAX_POINTS=6000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXACT=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&JSON.stringify(Object.keys(o).sort())===JSON.stringify([...keys].sort());
const sha256=b=>createHash('sha256').update(b).digest('hex');
const noStore={'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const kinds=new Set(['fairway','green','tee','bunker','water','water_hazard']);

function reply(res,status,body,headers={}){
 if(res.headersSent||res.writableEnded)return;
 res.writeHead(status,{'Content-Type':'application/json',...noStore,...headers});
 res.end(JSON.stringify(body));
}
function validRequestBody(value){
 if(!EXACT(value,['courseId','osmRef'])||typeof value.courseId!=='string'||value.courseId.length<1||
    value.courseId.length>180||value.courseId.trim()!==value.courseId||/[\u0000-\u001f\u007f]/.test(value.courseId)||
    !EXACT(value.osmRef,['type','id'])||!['node','way','relation'].includes(value.osmRef.type)||
    !Number.isSafeInteger(value.osmRef.id)||value.osmRef.id<=0)return false;
 return true;
}
function queryFor(osmRef){
 const root=osmRef.type==='way'?`way(${osmRef.id});`:`rel(${osmRef.id});`;
 return `[out:json][timeout:20];${root}map_to_area->.courseArea;way(area.courseArea)["golf"~"^(hole|fairway|green|tee|bunker|water|water_hazard)$"];way(area.courseArea)["natural"="water"];out tags geom;`;
}
async function boundedText(response,maxBytes){
 const length=Number(response.headers?.get?.('content-length'));
 if(Number.isFinite(length)&&length>maxBytes)throw Error('UPSTREAM_BODY_TOO_LARGE');
 if(!response.body){const b=Buffer.from(await response.arrayBuffer());if(b.length>maxBytes)throw Error('UPSTREAM_BODY_TOO_LARGE');return b;}
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('UPSTREAM_BODY_TOO_LARGE');}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock?.();}
 return Buffer.concat(chunks,size);
}
function geometryPoints(element){
 if(element?.type!=='way'||!Array.isArray(element.geometry)||element.geometry.length<2||element.geometry.length>MAX_POINTS)return null;
 const points=[];
 for(const p of element.geometry){
  if(!Number.isFinite(p?.lon)||!Number.isFinite(p?.lat)||Math.abs(p.lon)>180||Math.abs(p.lat)>85.05112878)return null;
  points.push([p.lon,p.lat]);
 }
 return points;
}
function explicitHoleOne(tags){
 const values=[tags?.ref,tags?.['golf:hole'],tags?.hole_number,tags?.['hole:number']].filter(v=>v!==undefined&&v!==null&&String(v).trim()!=='');
 return values.length>0&&values.every(v=>String(v).trim()==='1');
}
function pointsInside(points,bounds){return points.every(([lon,lat])=>lon>=bounds.west&&lon<=bounds.east&&lat>=bounds.south&&lat<=bounds.north);}
function feature(element,kind,points,hole){
 const closed=points.length>=4&&points[0][0]===points.at(-1)[0]&&points[0][1]===points.at(-1)[1];
 const type=kind==='hole'?'LineString':closed?'Polygon':'LineString';
 const coordinates=type==='Polygon'?[points]:points;
 return {type:'Feature',geometry:{type,coordinates},properties:{kind,...(hole===1?{hole:1}:{}),
  sourceId:`way/${element.id}`,source:SOURCE,license:LICENSE}};
}
function normalizeOverpass(elements,osmRef,rawBytes,now){
 if(!Array.isArray(elements)||elements.length>MAX_ELEMENTS)throw Error('UPSTREAM_SCHEMA_INVALID');
 const holes=[];
 for(const element of elements){
  if(element?.type!=='way'||!Number.isSafeInteger(element.id)||element.id<=0||!element.tags||typeof element.tags!=='object')continue;
  if(element.tags.golf==='hole'&&explicitHoleOne(element.tags)){
   const points=geometryPoints(element);if(points)holes.push({element,points});
  }
 }
 if(holes.length===0)throw Error('HOLE_ONE_NOT_MAPPED');
 if(holes.length!==1)throw Error('HOLE_ONE_AMBIGUOUS');
 const selected=holes[0],latMid=selected.points.reduce((s,p)=>s+p[1],0)/selected.points.length;
 const lonPad=Math.min(.004,.00065/Math.max(.25,Math.cos(latMid*Math.PI/180))),latPad=.00065;
 const bounds={west:Math.min(...selected.points.map(p=>p[0]))-lonPad,east:Math.max(...selected.points.map(p=>p[0]))+lonPad,
  south:Math.min(...selected.points.map(p=>p[1]))-latPad,north:Math.max(...selected.points.map(p=>p[1]))+latPad};
 const primary=feature(selected.element,'hole',selected.points,1),contexts=[];let pointsCount=selected.points.length;
 for(const element of elements){
  if(element===selected.element||element?.type!=='way'||!Number.isSafeInteger(element.id))continue;
  const tags=element.tags??{},golf=tags.golf;
  const kind=golf==='water'||tags.natural==='water'?'water_hazard':golf;
  if(!kinds.has(kind)|| (tags.ref!==undefined&&!explicitHoleOne({ref:tags.ref})) ||
     (tags['golf:hole']!==undefined&&!explicitHoleOne({'golf:hole':tags['golf:hole']})))continue;
  const pts=geometryPoints(element);if(!pts||!pointsInside(pts,bounds))continue;
  pointsCount+=pts.length;if(pointsCount>MAX_POINTS)throw Error('GEOMETRY_POINT_BOUND');
  contexts.push(feature(element,kind,pts,undefined));
  if(contexts.length>=79)break;
 }
 const fetchedAt=now(),expiresAt=fetchedAt+TTL;
 return Object.freeze({osmRef:Object.freeze({...osmRef}),sourceSHA256:sha256(rawBytes),sourceURL:FAIRWAYMAPPER_OVERPASS_URL,
  attribution:ATTRIBUTION,license:LICENSE,fetchedAt,expiresAt,
  holeOne:Object.freeze({number:1,features:Object.freeze([primary])}),contextFeatures:Object.freeze(contexts)});
}

/**
 * Authenticated, identity-scoped FairwayMapper OSM geometry lookup. The API
 * key is only accepted by the server-side constructor; course queries are
 * derived from a validated OSM way/relation ID, never accepted from a client.
 * Raw responses and normalized geometry remain process-memory-only.
 */
export function createFairwayMapperHoleOneHandler({apiKey,verifyMember,fetcher=fetch,now=Date.now,onStage=()=>{}}={}){
 if(typeof apiKey!=='string'||!/^fm_[A-Za-z0-9_-]{12,200}$/.test(apiKey)||typeof verifyMember!=='function'||typeof fetcher!=='function'||typeof now!=='function')
  throw Error('FAIRWAYMAPPER_RUNTIME_DEPENDENCIES_REQUIRED');
 const cache=new Map(),inflight=new Map();
 const stage=(name,code)=>{try{onStage({route:'fairwaymapper_hole_one',stage:name,code});}catch{}};
 async function load(osmRef){
  const key=`${osmRef.type}:${osmRef.id}`,old=cache.get(key),at=now();
  if(old&&old.expiresAt>at){cache.delete(key);cache.set(key,old);return old;}
  if(old)cache.delete(key);
  if(inflight.has(key))return inflight.get(key);
  const promise=(async()=>{
   stage('provider','dispatch_started');
   const response=await fetcher(FAIRWAYMAPPER_OVERPASS_URL,{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},
    body:new URLSearchParams({data:queryFor(osmRef)}).toString(),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
   if(response.status===429){stage('provider','rate_limited');throw Object.assign(Error('FAIRWAYMAPPER_RATE_LIMITED'),{status:429});}
   if(!response.ok){stage('provider','unavailable');throw Object.assign(Error('FAIRWAYMAPPER_UPSTREAM_UNAVAILABLE'),{status:502});}
   const raw=await boundedText(response,MAX_UPSTREAM);let parsed;
   try{parsed=JSON.parse(raw.toString('utf8'));}catch{throw Object.assign(Error('FAIRWAYMAPPER_RESPONSE_INVALID'),{status:502});}
   const result=normalizeOverpass(parsed?.elements,osmRef,raw,now);
   const stored=Object.freeze({...result,expiresAt:Math.min(result.expiresAt,result.fetchedAt+TTL)});
   cache.set(key,stored);while(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value);
   stage('geometry','validated');return stored;
  })();
  inflight.set(key,promise);
  try{return await promise;}finally{inflight.delete(key);}
 }
 return async(req,res)=>{
  if(req.method!=='POST'||req.url!==FAIRWAYMAPPER_HOLE_ONE_PATH){reply(res,404,{available:false,error:'NOT_FOUND'});return;}
  if(req.socket?.encrypted!==true||req.headers?.origin||req.headers?.['sec-fetch-mode']){stage('auth','transport_rejected');reply(res,403,{available:false,error:'SECURE_REQUEST_REQUIRED'});return;}
  const auth=req.headers?.authorization;
  if(typeof auth!=='string'||auth.length>8192||!/^Bearer [A-Za-z0-9._~+/-]+=*$/.test(auth)){stage('auth','missing_or_malformed');reply(res,401,{available:false,error:'AUTH_REQUIRED'});return;}
  let member;try{member=await verifyMember(auth.slice(7));}catch{member=null;}
  if(!UUID.test(member?.id??'')||!Number.isSafeInteger(member?.expiresAt)||member.expiresAt<=now()){
   stage('auth','rejected');reply(res,401,{available:false,error:'AUTH_REQUIRED'});return;
  }
  let bytes=0,chunks=[];
  try{
   for await(const chunk of req){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>MAX_REQUEST)throw Error('REQUEST_BOUND');chunks.push(b);}
   let body;try{body=JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'));}catch{throw Error('REQUEST_INVALID');}finally{chunks=[];}
   if(!validRequestBody(body)){reply(res,400,{available:false,error:'INVALID_OSM_COURSE_IDENTITY'});return;}
   if(body.osmRef.type==='node'){reply(res,422,{available:false,error:'OSM_COURSE_BOUNDARY_REQUIRED'});return;}
   const data=await load(body.osmRef);
   if(req.aborted||res.destroyed||res.writableEnded)return;
   const output={schemaVersion:FAIRWAYMAPPER_HOLE_ONE_SCHEMA,courseId:body.courseId,osmRef:data.osmRef,
    sourceSHA256:data.sourceSHA256,sourceURL:data.sourceURL,attribution:data.attribution,license:data.license,
    fetchedAt:data.fetchedAt,expiresAt:data.expiresAt,holeOne:data.holeOne,contextFeatures:data.contextFeatures};
   const outputBytes=Buffer.from(JSON.stringify(output));
   if(outputBytes.length>256*1024){reply(res,502,{available:false,error:'GEOMETRY_RESPONSE_BOUND'});return;}
   stage('response','success');reply(res,200,output);
  }catch(error){
   if(res.headersSent||res.writableEnded)return;
   const status=error?.status===429?429:error?.status===502||['UPSTREAM_BODY_TOO_LARGE','UPSTREAM_SCHEMA_INVALID','GEOMETRY_POINT_BOUND'].includes(error?.message)?502:
    error?.message==='HOLE_ONE_NOT_MAPPED'?404:error?.message==='HOLE_ONE_AMBIGUOUS'?409:
    ['REQUEST_BOUND','REQUEST_INVALID'].includes(error?.message)?400:503;
   const code=['FAIRWAYMAPPER_RATE_LIMITED','FAIRWAYMAPPER_UPSTREAM_UNAVAILABLE','FAIRWAYMAPPER_RESPONSE_INVALID','HOLE_ONE_NOT_MAPPED','HOLE_ONE_AMBIGUOUS','UPSTREAM_BODY_TOO_LARGE','UPSTREAM_SCHEMA_INVALID','GEOMETRY_POINT_BOUND','REQUEST_BOUND','REQUEST_INVALID'].includes(error?.message)?error.message:'FAIRWAYMAPPER_UNAVAILABLE';
   stage('response',code);reply(res,status,{available:false,error:code});
  }finally{chunks.length=0;}
 };
}

/** Key-file preparation uses the existing mode-0600 owner-only reader. */
export async function prepareFairwayMapperHoleOneRuntime({apiKeyFile,verifyMember,readPrivate}={}){
 if(typeof apiKeyFile!=='string'||!apiKeyFile.startsWith('/')||typeof readPrivate!=='function')throw Error('FAIRWAYMAPPER_KEY_FILE_REQUIRED');
 // The November 19 setup stores protected metadata and the token in a
 // multi-line 0600 file. Extract exactly one documented key; never treat the
 // whole file as a token or emit the matched value in diagnostics.
 const matches=String(await readPrivate(apiKeyFile)).match(/fm_[A-Za-z0-9_-]{16,200}/g)??[];
 if(matches.length!==1)throw Error('FAIRWAYMAPPER_KEY_FILE_INVALID');
 const apiKey=matches[0];
 const handler=createFairwayMapperHoleOneHandler({apiKey,verifyMember});
 return Object.freeze({handler,route:FAIRWAYMAPPER_HOLE_ONE_PATH,providerRequestsOnStartup:0});
}

export function fairwayMapperHoleOneQueryForTesting(osmRef){return queryFor(osmRef);}
