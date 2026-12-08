import {createHash,X509Certificate} from 'node:crypto';
import {mkdir,open,lstat,readdir,readFile,rename,unlink} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {FAIRWAYMAPPER_HOLE_ONE_PATH} from './fairwaymapper-hole-one.mjs';
import {verifyMemberCourseDiscoveryReceiptV2} from '../session5/member-course-discovery-v2.mjs';

export const FAIRWAYMAPPER_COURSE_GEOMETRY_PATH='/session5/fairwaymapper/course-geometry';
export const FAIRWAYMAPPER_OPEN_DATA_PATH='/session5/fairwaymapper/open-data';
export const FAIRWAYMAPPER_COURSE_GEOMETRY_SCHEMA='soulgolf.fairwaymapper-course-geometry.v2';
export const FAIRWAYMAPPER_DIRECTORY_FILE_SHA256='284e9a0b984411b91ed4a95a036de3fc8c89349e45ada84ccde2a9133e9344a3';
export const FAIRWAYMAPPER_CACHE_TTL_MS=30*24*60*60*1000;
const UPSTREAM='https://api.fairwaymapper.com/api/interpreter';
const LICENSE='ODbL-1.0';
const ATTRIBUTION='© OpenStreetMap contributors · Open Database License (ODbL-1.0) · https://www.openstreetmap.org/copyright';
const SOURCE='FairwayMapper / OpenStreetMap';
const MAX_REQUEST=48*1024,MAX_UPSTREAM=2*1024*1024,MAX_ELEMENTS=1600,MAX_POINTS=6000,MAX_RESPONSE=256*1024;
const MAX_CACHE_ENTRIES=512,MAX_CACHE_FILE=512*1024,MAX_REQUESTS_PER_MINUTE=50,MAX_MONTHLY_REQUESTS=20_000;
const NEGATIVE_CACHE_TTL_MS=6*60*60_000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS=new Set(['hole','fairway','green','tee','bunker','water','water_hazard']);
const sha256=value=>createHash('sha256').update(value).digest('hex');
const noStore={'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  JSON.stringify(Object.keys(value).sort())===JSON.stringify([...keys].sort());

function reply(res,status,body,headers={}){
 if(res.headersSent||res.writableEnded)return;
 res.writeHead(status,{'Content-Type':'application/json',...noStore,...headers});res.end(JSON.stringify(body));
}
function validBody(value){
 const courseId=typeof value?.courseId==='string'&&value.courseId.length>0&&value.courseId.length<=180&&
  value.courseId.trim()===value.courseId&&!/[\u0000-\u001f\u007f]/.test(value.courseId);
 if(!courseId)return false;
 if(exact(value,['courseId','osmRef']))return exact(value.osmRef,['type','id'])&&
  ['node','way','relation'].includes(value.osmRef.type)&&Number.isSafeInteger(value.osmRef.id)&&value.osmRef.id>0;
 // New uncached courses carry a signed provider discovery receipt. The client
 // supplies no OSM ID, name, coordinates or locality to be trusted.
 return exact(value,['courseId','discoveryReceipt'])&&value.discoveryReceipt&&typeof value.discoveryReceipt==='object'&&!Array.isArray(value.discoveryReceipt);
}
function normalizeName(value){return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('en-US').replace(/[^a-z0-9]+/g,' ').trim();}
function canonicalRegion(value){return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('en-US').replace(/[^a-z0-9]+/g,'').replace(/^unitedstatesofamerica$/,'us');}
function providerCourseFromReceipt(receipt,{pinnedCA,memberId,publicId,now}){
 if(!Buffer.isBuffer(pinnedCA))throw Error('COURSE_DISCOVERY_TRUST_UNAVAILABLE');
 const verified=verifyMemberCourseDiscoveryReceiptV2(receipt,{pinnedCA,memberId,publicId,now});
 const candidate=verified.candidates.find(item=>item.publicId===publicId),query=verified.query;
 if(!candidate||normalizeName(candidate.name)!==normalizeName(query.name)||
   normalizeName(candidate.city)!==normalizeName(query.city)||canonicalRegion(candidate.regionCode)!==canonicalRegion(query.regionCode)||
   canonicalRegion(candidate.countryCode)!==canonicalRegion(query.countryCode))throw Error('COURSE_DISCOVERY_LOCALITY_UNVERIFIED');
 return Object.freeze({providerPublicId:publicId,name:candidate.name.trim(),city:candidate.city.trim(),regionCode:candidate.regionCode.trim(),
  countryCode:candidate.countryCode.toUpperCase(),postalCode:candidate.postalCode??null,
  discoveryReceiptSHA256:sha256(Buffer.from(JSON.stringify(receipt))),dynamicIdentity:true});
}
function exactOSMQuery(course){
 const name=qlString(course.name);
 return `[out:json][timeout:20];(nwr["golf"="course"]["name"=${name}];nwr["leisure"="golf_course"]["name"=${name}];);out center tags;`;
}
function osmLocalityMatches(tags,course){
 const city=tags?.['addr:city']??tags?.['is_in:city'];
 const region=tags?.['addr:state']??tags?.['is_in:state'];
 const country=tags?.['addr:country']??tags?.['is_in:country'];
 const postcode=tags?.['addr:postcode'];
 if(normalizeName(tags?.name)!==normalizeName(course.name)||normalizeName(city)!==normalizeName(course.city)||
    canonicalRegion(region)!==canonicalRegion(course.regionCode))return false;
 if(country){if(canonicalRegion(country)!==canonicalRegion(course.countryCode))return false;}
 else if(!course.postalCode||!postcode||normalizeName(postcode)!==normalizeName(course.postalCode))return false;
 return !course.postalCode||!postcode||normalizeName(postcode)===normalizeName(course.postalCode);
}
function directoryEntries(directory){
 if(!directory||directory.schema!=='soulgolf.osm-course-directory.v1'||directory.license!==LICENSE||
    !/openstreetmap contributors/i.test(directory.attribution)||!Array.isArray(directory.courses)||directory.courses.length<1||directory.courses.length>5000)
  throw Error('FAIRWAYMAPPER_DIRECTORY_INVALID');
 const map=new Map();
 for(const course of directory.courses){
  if(!['way','relation','node'].includes(course?.osmType)||!Number.isSafeInteger(course?.osmId)||course.osmId<=0||
     typeof course.name!=='string'||!course.name.trim()||course.name.length>180||
     !Number.isFinite(course.latitude)||Math.abs(course.latitude)>85||!Number.isFinite(course.longitude)||Math.abs(course.longitude)>180)continue;
  const key=`${course.osmType}:${course.osmId}`;if(map.has(key))throw Error('FAIRWAYMAPPER_DIRECTORY_DUPLICATE_IDENTITY');
  map.set(key,Object.freeze({osmRef:Object.freeze({type:course.osmType,id:course.osmId}),name:course.name.trim(),
   latitude:course.latitude,longitude:course.longitude,city:typeof course.city==='string'?course.city:'',state:typeof course.state==='string'?course.state:''}));
 }
 return map;
}
function qlString(value){return `"${String(value).replaceAll('\\','\\\\').replaceAll('"','\\"')}"`;}
function queryFor(course){
 const {type,id}=course.osmRef;
 if(type==='node')return `[out:json][timeout:20];node(${id})->.courseNode;.courseNode is_in->.candidateAreas;area.candidateAreas["golf"="course"]["name"=${qlString(course.name)}]->.courseArea;.courseArea out tags;(way(area.courseArea)["golf"~"^(hole|fairway|green|tee|bunker|water|water_hazard)$"];way(area.courseArea)["natural"="water"];rel(area.courseArea)["golf"~"^(hole|fairway|green|tee|bunker|water|water_hazard)$"];rel(area.courseArea)["natural"="water"];);out tags geom;`;
 const root=type==='way'?`way(${id})`:`rel(${id})`;
 return `[out:json][timeout:20];${root}->.courseRoot;.courseRoot map_to_area->.courseArea;.courseRoot out tags geom;(way(area.courseArea)["golf"~"^(hole|fairway|green|tee|bunker|water|water_hazard)$"];way(area.courseArea)["natural"="water"];rel(area.courseArea)["golf"~"^(hole|fairway|green|tee|bunker|water|water_hazard)$"];rel(area.courseArea)["natural"="water"];);out tags geom;`;
}
async function boundedText(response,maxBytes){
 const length=Number(response.headers?.get?.('content-length'));if(Number.isFinite(length)&&length>maxBytes)throw Error('UPSTREAM_BODY_TOO_LARGE');
 if(!response.body){const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>maxBytes)throw Error('UPSTREAM_BODY_TOO_LARGE');return bytes;}
 const reader=response.body.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('UPSTREAM_BODY_TOO_LARGE');}parts.push(Buffer.from(value));}}
 finally{reader.releaseLock?.();}
 return Buffer.concat(parts,size);
}
function pointsFor(element){
 if(element?.type!=='way'||!Array.isArray(element.geometry)||element.geometry.length<2)return null;
 const points=[];for(const point of element.geometry){if(!Number.isFinite(point?.lon)||!Number.isFinite(point?.lat)||Math.abs(point.lon)>180||Math.abs(point.lat)>85.05112878)return null;points.push([point.lon,point.lat]);}
 return points;
}
function featureKind(tags){return tags?.golf==='water'||tags?.natural==='water'?'water_hazard':tags?.golf;}
function explicitHoleNumber(tags){
 const values=[tags?.ref,tags?.['golf:hole'],tags?.hole_number,tags?.['hole:number']].filter(v=>v!==undefined&&v!==null&&String(v).trim()!=='');
 if(!values.length)return null;const parsed=values.map(v=>/^\d{1,2}$/.test(String(v).trim())?Number(String(v).trim()):NaN);
 if(parsed.some(n=>!Number.isInteger(n)||n<1||n>36)||new Set(parsed).size!==1)return null;return parsed[0];
}
function normalizeElements(elements,course,rawBytes,osmTimestamp,fetchedAt){
 if(!Array.isArray(elements)||elements.length>MAX_ELEMENTS)throw Error('UPSTREAM_SCHEMA_INVALID');
 const identityFound=elements.some(e=>e?.type===course.osmRef.type&&e?.id===course.osmRef.id);
 if(course.osmRef.type!=='node'&&!identityFound)throw Error('COURSE_IDENTITY_NOT_RETURNED');
 if(course.dynamicIdentity){
  const root=elements.find(e=>e?.type===course.osmRef.type&&e?.id===course.osmRef.id);
  if(!root||!(root.tags?.golf==='course'||root.tags?.leisure==='golf_course')||normalizeName(root.tags?.name)!==normalizeName(course.name)||
    !osmLocalityMatches(root.tags,course))throw Error('COURSE_ROOT_IDENTITY_MISMATCH');
 }
 if(course.osmRef.type==='node'){
  const matchingAreas=elements.filter(e=>e?.type==='area'&&e?.tags?.golf==='course'&&normalizeName(e.tags.name)===normalizeName(course.name));
  if(matchingAreas.length!==1)throw Error(matchingAreas.length?'COURSE_AREA_AMBIGUOUS':'COURSE_AREA_NOT_MAPPED');
 }
 let pointCount=0;const features=[];
 const addFeature=(element,kind,holeNumber,points,sourceId)=>{
  if(!points)return;if(features.length>=MAX_ELEMENTS)throw Error('UPSTREAM_SCHEMA_INVALID');
  pointCount+=points.length;if(pointCount>MAX_POINTS)throw Error('GEOMETRY_POINT_BOUND');
  const closed=points.length>=4&&points[0][0]===points.at(-1)[0]&&points[0][1]===points.at(-1)[1];
  const geometryType=kind==='hole'?'LineString':closed?'Polygon':'LineString';
  features.push({type:'Feature',geometry:{type:geometryType,coordinates:geometryType==='Polygon'?[points]:points},properties:{kind,...(holeNumber?{hole:holeNumber}:{}),sourceId,source:SOURCE,license:LICENSE,attribution:ATTRIBUTION}});
 };
 for(const element of elements){
  if(!Number.isSafeInteger(element?.id)||element.id<=0||!element.tags||typeof element.tags!=='object')continue;
  const kind=featureKind(element.tags);if(!KINDS.has(kind))continue;
  const holeNumber=kind==='hole'?explicitHoleNumber(element.tags):explicitHoleNumber({ref:element.tags['golf:hole']??element.tags.hole_number??element.tags['hole:number']});
  if(element.type==='way'){addFeature(element,kind,holeNumber,pointsFor(element),`way/${element.id}`);continue;}
  // Explicitly tagged hole relations can carry the numbering while member
  // ways carry the geometry. Preserve that relation and member provenance;
  // never infer the number from proximity or member order.
  if(element.type==='relation'&&Array.isArray(element.members))for(const member of element.members){
   if(member?.type==='way'&&!Number.isSafeInteger(member.ref))continue;
   if(member?.type!=='way'||!Array.isArray(member.geometry)||member.geometry.length<2)continue;
   const points=[];for(const p of member.geometry){if(!Number.isFinite(p?.lon)||!Number.isFinite(p?.lat)||Math.abs(p.lon)>180||Math.abs(p.lat)>85.05112878){points.length=0;break;}points.push([p.lon,p.lat]);}
   if(points.length>=2)addFeature(element,kind,holeNumber,points,`relation/${element.id}/way/${member.ref}`);
  }
 }
 if(!features.length)throw Error('COURSE_GEOMETRY_NOT_MAPPED');
 const holeGroups=new Map();for(const f of features)if(f.properties.kind==='hole'&&Number.isInteger(f.properties.hole)){
  const list=holeGroups.get(f.properties.hole)??[];list.push(f);holeGroups.set(f.properties.hole,list);
 }
 const holes=[...holeGroups].sort((a,b)=>a[0]-b[0]).map(([number,items])=>({number,unique:items.length===1,features:items}));
 const holeOne=holes.find(h=>h.number===1&&h.unique);
 const holeOneCount=holeGroups.get(1)?.length??0;
 const selected=holeOne?.features??features;
 const context=holeOne?features.filter(f=>f!==holeOne.features[0]):[];
 const cacheExpiry=fetchedAt+FAIRWAYMAPPER_CACHE_TTL_MS;
 return Object.freeze({cacheSchema:FAIRWAYMAPPER_COURSE_GEOMETRY_SCHEMA,osmRef:course.osmRef,courseName:course.name,sourceSHA256:sha256(rawBytes),
  sourceURL:UPSTREAM,attribution:ATTRIBUTION,license:LICENSE,osmTimestamp,fetchedAt,expiresAt:cacheExpiry,features:Object.freeze(features),holes:Object.freeze(holes),
  thumbnail:Object.freeze({scope:holeOne?'hole-one':'course-overview',holeNumber:holeOne?1:null,holeOneMapping:holeOne?'unique':holeOneCount?'ambiguous':'not-mapped',features:Object.freeze(selected.slice(0,80))}),
  ...(holeOne?{contextFeatures:Object.freeze(context.slice(0,79))}:{})});
}
function validCached(value,course,now){
 if(!course?.osmRef)return false;
 return value?.cacheSchema===FAIRWAYMAPPER_COURSE_GEOMETRY_SCHEMA&&value.osmRef?.type===course.osmRef.type&&value.osmRef?.id===course.osmRef.id&&
  value.courseName===course.name&&/^[a-f0-9]{64}$/.test(value.sourceSHA256)&&value.sourceURL===UPSTREAM&&value.license===LICENSE&&
  /openstreetmap contributors/i.test(value.attribution)&&Number.isFinite(value.fetchedAt)&&Number.isFinite(value.expiresAt)&&
  value.fetchedAt<=now&&value.expiresAt>now&&value.expiresAt===value.fetchedAt+FAIRWAYMAPPER_CACHE_TTL_MS&&
  Array.isArray(value.features)&&value.features.length>0&&value.features.length<=MAX_ELEMENTS;
}
function filenameFor(ref){return `${ref.type}-${ref.id}.json`;}
export async function createFairwayMapperDiskCache(cacheDirectory){
 if(typeof cacheDirectory!=='string'||!cacheDirectory.startsWith('/'))throw Error('FAIRWAYMAPPER_CACHE_DIRECTORY_REQUIRED');
 const directory=resolve(cacheDirectory);await mkdir(directory,{recursive:true,mode:0o700});const dirState=await lstat(directory);
 if(!dirState.isDirectory()||dirState.isSymbolicLink()||(dirState.mode&0o077)!==0||(typeof process.getuid==='function'&&dirState.uid!==process.getuid()))throw Error('FAIRWAYMAPPER_CACHE_DIRECTORY_UNSAFE');
 const read=async ref=>{const path=join(directory,filenameFor(ref));try{const state=await lstat(path);if(!state.isFile()||state.isSymbolicLink()||(state.mode&0o077)!==0||(typeof process.getuid==='function'&&state.uid!==process.getuid())||state.size>MAX_CACHE_FILE)return null;return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error?.code==='ENOENT'||error instanceof SyntaxError)return null;throw error;}};
 const write=async(ref,value)=>{const path=join(directory,filenameFor(ref)),temp=join(directory,`.${basename(path)}.${process.pid}.${createHash('sha256').update(String(Math.random())).digest('hex').slice(0,12)}.tmp`),bytes=Buffer.from(JSON.stringify(value));
  if(bytes.length>MAX_CACHE_FILE)throw Error('GEOMETRY_CACHE_ENTRY_TOO_LARGE');
  try{await lstat(path);}catch(error){if(error?.code!=='ENOENT')throw error;let entries=await list();if(entries.length>=MAX_CACHE_ENTRIES){for(const old of entries.filter(v=>Number.isFinite(v?.expiresAt)&&v.expiresAt<=value.fetchedAt)){await unlink(join(directory,filenameFor(old.osmRef))).catch(()=>{});}entries=await list();if(entries.length>=MAX_CACHE_ENTRIES)throw Error('FAIRWAYMAPPER_CACHE_CAPACITY');}}
  let handle;try{handle=await open(temp,'wx',0o600);await handle.writeFile(bytes);await handle.sync();await handle.close();handle=null;await rename(temp,path);}finally{if(handle)await handle.close().catch(()=>{});await unlink(temp).catch(()=>{});}
 };
 const list=async()=>{const rows=[];for(const name of await readdir(directory)){if(!/^(?:way|relation|node)-\d+\.json$/.test(name))continue;try{const state=await lstat(join(directory,name));if(state.isFile()&&!state.isSymbolicLink()&&(state.mode&0o077)===0&&state.size<=MAX_CACHE_FILE)rows.push(JSON.parse(await readFile(join(directory,name),'utf8')));}catch{/* corrupt cache entries are excluded; later refresh may replace them */}}return rows;};
 let quotaQueue=Promise.resolve();
 const consumeProviderRequest=now=>{const action=async()=>{const month=new Date(now).toISOString().slice(0,7),path=join(directory,'usage.json');let state={month,requests:0};try{const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||(st.mode&0o077)!==0||(typeof process.getuid==='function'&&st.uid!==process.getuid())||st.size>4096)throw Error('FAIRWAYMAPPER_USAGE_STATE_UNSAFE');const parsed=JSON.parse(await readFile(path,'utf8'));if(parsed?.schema==='fairwaymapper.usage.v1'&&/^\d{4}-\d{2}$/.test(parsed.month)&&Number.isSafeInteger(parsed.requests)&&parsed.requests>=0)state=parsed;}catch(error){if(error?.code!=='ENOENT')throw error;}
  if(state.month!==month)state={month,requests:0};if(state.requests>=MAX_MONTHLY_REQUESTS){const [year,monthNumber]=month.split('-').map(Number);throw Object.assign(Error('MONTHLY_PLAN_LIMIT_REACHED'),{status:429,retryAfter:Math.max(1000,Date.UTC(year,monthNumber,1)-now)});}
  const next={schema:'fairwaymapper.usage.v1',month,requests:state.requests+1},temp=join(directory,`.usage.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);let handle;
  try{handle=await open(temp,'wx',0o600);await handle.writeFile(JSON.stringify(next));await handle.sync();await handle.close();handle=null;await rename(temp,path);}finally{if(handle)await handle.close().catch(()=>{});await unlink(temp).catch(()=>{});}
 };
 const result=quotaQueue.then(action,action);quotaQueue=result.then(()=>{},()=>{});return result;};
 return Object.freeze({read,write,list,consumeProviderRequest,directory});
}
function retryAfterMs(headers,now){
 const retry=headers?.get?.('retry-after');if(retry!==null&&retry!==undefined){const seconds=Number(retry);if(Number.isFinite(seconds)&&seconds>=0)return Math.min(60*60_000,seconds*1000);const date=Date.parse(retry);if(Number.isFinite(date))return Math.max(1000,Math.min(60*60_000,date-now));}
 const reset=headers?.get?.('x-ratelimit-reset')??headers?.get?.('ratelimit-reset');if(reset){const number=Number(reset);const deadline=Number.isFinite(number)?(number<1e12?number*1000:number):Date.parse(reset);if(Number.isFinite(deadline))return Math.max(1000,Math.min(60*60_000,deadline-now));}
 return 60_000;
}

/** Authenticated geometry retrieval. Existing directory references remain supported;
 * uncached courses require a member-bound signed STRACKA discovery receipt and
 * are resolved to a uniquely matching OSM identity before geometry is fetched. */
export function createFairwayMapperCourseGeometryHandler({apiKey,verifyMember,directory,pinnedCA=null,cacheStore,fetcher=fetch,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),random=Math.random,onStage=()=>{},onDiagnostic=()=>{}}={}){
 if(typeof apiKey!=='string'||!/^fm_[A-Za-z0-9_-]{12,200}$/.test(apiKey)||typeof verifyMember!=='function'||typeof fetcher!=='function'||typeof now!=='function')throw Error('FAIRWAYMAPPER_RUNTIME_DEPENDENCIES_REQUIRED');
 let trustedDiscoveryCA=null;try{if(Buffer.isBuffer(pinnedCA)){new X509Certificate(pinnedCA);trustedDiscoveryCA=pinnedCA;}}catch{}
 const courses=directory?directoryEntries(directory):new Map(),memory=new Map(),negative=new Map(),inflight=new Map(),requestTimes=[];let blockedUntil=0;
 const store=cacheStore??{read:async()=>null,write:async()=>{},list:async()=>[]};
 const stage=(name,code)=>{try{onStage({route:'fairwaymapper_course_geometry',stage:name,code});}catch{}};
 async function fetchGeometry(course){
  const current=now();while(requestTimes.length&&requestTimes[0]<=current-60_000)requestTimes.shift();if(requestTimes.length>=MAX_REQUESTS_PER_MINUTE)throw Object.assign(Error('LOCAL_RATE_LIMITED'),{status:429,retryAfter:Math.max(1000,60_000-(current-requestTimes[0]))});
  if(blockedUntil>current)throw Object.assign(Error('FAIRWAYMAPPER_RATE_LIMITED'),{status:429,retryAfter:blockedUntil-current});
  const body=new URLSearchParams({data:queryFor(course)}).toString();let response,raw;
  for(let attempt=0;attempt<2;attempt++){
   await store.consumeProviderRequest?.(now());requestTimes.push(now());stage('provider',attempt?'retry_started':'dispatch_started');
   try{response=await fetcher(UPSTREAM,{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});}
   catch(error){if(attempt===0){await sleep(250+Math.floor(random()*251));continue;}throw Object.assign(Error('FAIRWAYMAPPER_NETWORK_FAILURE'),{status:503});}
   if(response.status===429){const delay=retryAfterMs(response.headers,now());blockedUntil=now()+delay;throw Object.assign(Error('FAIRWAYMAPPER_RATE_LIMITED'),{status:429,retryAfter:delay});}
   if(response.status>=500&&attempt===0){await sleep(250+Math.floor(random()*251));continue;}
   if(!response.ok)throw Object.assign(Error(response.status>=500?'FAIRWAYMAPPER_UPSTREAM_UNAVAILABLE':'FAIRWAYMAPPER_REQUEST_REJECTED'),{status:response.status>=500?502:502});
   try{raw=await boundedText(response,MAX_UPSTREAM);}catch(error){throw Object.assign(error,{status:502});}
   break;
  }
  if(!raw)throw Object.assign(Error('FAIRWAYMAPPER_UPSTREAM_UNAVAILABLE'),{status:502});
  let parsed;try{parsed=JSON.parse(raw.toString('utf8'));}catch{throw Object.assign(Error('FAIRWAYMAPPER_RESPONSE_INVALID'),{status:502});}
  const fetchedAt=now(),osmTimestamp=typeof parsed?.osm3s?.timestamp_osm_base==='string'?parsed.osm3s.timestamp_osm_base:null;
  let geometry;try{geometry=normalizeElements(parsed?.elements,course,raw,osmTimestamp,fetchedAt);}catch(error){
   if(['COURSE_GEOMETRY_NOT_MAPPED','COURSE_AREA_NOT_MAPPED'].includes(error?.message))negative.set(`${course.osmRef.type}:${course.osmRef.id}`,{code:error.message,expiresAt:fetchedAt+NEGATIVE_CACHE_TTL_MS});
   throw error;
  }
  if(Buffer.byteLength(JSON.stringify(geometry))>MAX_RESPONSE-2048)throw Object.assign(Error('GEOMETRY_RESPONSE_BOUND'),{status:502});
  // A 200 response used to be returned even when the durable cache write
  // failed. That made a map appear to work for one request while every later
  // selection refetched provider geometry and the open-data route stayed
  // empty. Do not report success as populated unless the protected disk write
  // completed; retain the bounded in-memory cache only after durable commit.
  try{
   const stored=await store.write(course.osmRef,geometry);
   if(stored===false)throw Error('GEOMETRY_CACHE_WRITE_FAILED');
  }catch{
   stage('cache','write_failed');
   throw Object.assign(Error('GEOMETRY_CACHE_WRITE_FAILED'),{status:503});
  }
  const key=`${course.osmRef.type}:${course.osmRef.id}`;negative.delete(key);memory.set(key,geometry);while(memory.size>MAX_CACHE_ENTRIES)memory.delete(memory.keys().next().value);
  stage('geometry','validated');return geometry;
 }
 async function resolveDynamicOSM(course){
  const current=now();while(requestTimes.length&&requestTimes[0]<=current-60_000)requestTimes.shift();
  if(requestTimes.length>=MAX_REQUESTS_PER_MINUTE)throw Object.assign(Error('LOCAL_RATE_LIMITED'),{status:429,retryAfter:Math.max(1000,60_000-(current-requestTimes[0]))});
  if(blockedUntil>current)throw Object.assign(Error('FAIRWAYMAPPER_RATE_LIMITED'),{status:429,retryAfter:blockedUntil-current});
  const body=new URLSearchParams({data:exactOSMQuery(course)}).toString();
  let response;try{await store.consumeProviderRequest?.(now());requestTimes.push(now());stage('identity','osm_search_started');
   response=await fetcher(UPSTREAM,{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  }catch{throw Object.assign(Error('OSM_IDENTITY_LOOKUP_UNAVAILABLE'),{status:503});}
  if(!response.ok)throw Object.assign(Error(response.status===429?'FAIRWAYMAPPER_RATE_LIMITED':'OSM_IDENTITY_LOOKUP_UNAVAILABLE'),{status:response.status===429?429:503});
  let parsed;try{parsed=JSON.parse((await boundedText(response,MAX_UPSTREAM)).toString('utf8'));}catch{throw Object.assign(Error('OSM_IDENTITY_RESPONSE_INVALID'),{status:502});}
  if(!Array.isArray(parsed?.elements)||parsed.elements.length>MAX_ELEMENTS)throw Object.assign(Error('OSM_IDENTITY_RESPONSE_INVALID'),{status:502});
  const candidates=parsed.elements.filter(e=>['node','way','relation'].includes(e?.type)&&Number.isSafeInteger(e?.id)&&e.id>0&&
   (e.tags?.golf==='course'||e.tags?.leisure==='golf_course')&&osmLocalityMatches(e.tags,course));
  if(candidates.length!==1)throw Object.assign(Error(candidates.length?'OSM_IDENTITY_AMBIGUOUS':'OSM_IDENTITY_NOT_FOUND'),{status:candidates.length?409:404});
  stage('identity','osm_identity_resolved');return Object.freeze({...course,osmRef:Object.freeze({type:candidates[0].type,id:candidates[0].id})});
 }
 async function load(course){
  const key=`${course.osmRef.type}:${course.osmRef.id}`,current=now(),hot=memory.get(key);
  if(validCached(hot,course,current))return hot;
  if(hot)memory.delete(key);
  try{const disk=await store.read(course.osmRef);if(validCached(disk,course,now())){memory.set(key,disk);return disk;}}catch{stage('cache','read_failed');}
  const miss=negative.get(key);if(miss&&miss.expiresAt>now())throw Object.assign(Error(miss.code),{status:miss.code==='COURSE_AREA_NOT_MAPPED'?404:404});if(miss)negative.delete(key);
  if(inflight.has(key))return inflight.get(key);
  const promise=fetchGeometry(course);inflight.set(key,promise);try{return await promise;}finally{inflight.delete(key);}
 }
 return async(req,res)=>{
  const requestUrl=new URL(req.url,'https://development.invalid');
  if(requestUrl.pathname===FAIRWAYMAPPER_OPEN_DATA_PATH){
   if(req.method!=='GET'||req.socket?.encrypted!==true){reply(res,404,{available:false,error:'NOT_FOUND'});return;}
   if(!directory){reply(res,503,{available:false,error:'STATIC_DIRECTORY_UNAVAILABLE'});return;}
   try{const common={schemaVersion:'soulgolf.fairwaymapper-open-data.v1',license:LICENSE,attribution:ATTRIBUTION,sourceURL:UPSTREAM,
     directoryLicense:directory.license,directoryAttribution:directory.attribution,directorySourceResponseSHA256:directory.sourceResponseSHA256,
     directoryFetchedAt:directory.fetchedAt,directoryOsmTimestamp:directory.osmTimestamp};
    const refParam=requestUrl.searchParams.get('osmRef');let payload;
    if(refParam){const match=/^(node|way|relation):(\d+)$/.exec(refParam),ref=match?{type:match[1],id:Number(match[2])}:null,course=ref&&courses.get(`${ref.type}:${ref.id}`);
     if(!course){reply(res,404,{available:false,error:'COURSE_NOT_IN_TRUSTED_DIRECTORY'});return;}
     const value=await store.read(ref);if(!validCached(value,course,now())){reply(res,404,{available:false,error:'ODBL_DATA_NOT_CACHED'});return;}
     payload={...common,directoryCourse:{osmRef:course.osmRef,name:course.name,latitude:course.latitude,longitude:course.longitude,city:course.city,state:course.state},courseGeometry:value};
    }else payload={...common,directoryCourses:directory.courses.map(c=>({osmRef:{type:c.osmType,id:c.osmId},name:c.name,latitude:c.latitude,longitude:c.longitude,city:c.city,state:c.state}))};
    if(Buffer.byteLength(JSON.stringify(payload))>4*1024*1024){reply(res,413,{available:false,error:'OPEN_DATA_EXPORT_BOUND'});return;}reply(res,200,payload,{'Cache-Control':'public, max-age=60'});
   }catch{reply(res,503,{available:false,error:'OPEN_DATA_EXPORT_UNAVAILABLE'});}return;
  }
  const isHoleOne=req.method==='POST'&&req.url===FAIRWAYMAPPER_HOLE_ONE_PATH;
  const isCourseGeometry=req.method==='POST'&&req.url===FAIRWAYMAPPER_COURSE_GEOMETRY_PATH;
  if(!isHoleOne&&!isCourseGeometry){reply(res,404,{available:false,error:'NOT_FOUND'});return;}
  const traceHeader=req.headers?.['x-soulgolf-geometry-attempt'];
  const attemptId=typeof traceHeader==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(traceHeader)?traceHeader:null;
  let matched=false,geometryStage='authentication';
  const send=(httpStatus,body,headers)=>{
   if(attemptId)try{
    onDiagnostic({attemptId,stage:httpStatus===200?'response':geometryStage,httpStatus,code:body.error??'GEOMETRY_RESPONSE_SENT',identityMatched:matched,
     ...(body.thumbnail?.holeOneMapping?{holeOneMapping:body.thumbnail.holeOneMapping}:{})});
   }catch{}
   reply(res,httpStatus,body,headers);
  };
  if(req.socket?.encrypted!==true||req.headers?.origin||req.headers?.['sec-fetch-mode']){stage('auth','transport_rejected');send(403,{available:false,error:'SECURE_REQUEST_REQUIRED'});return;}
  const auth=req.headers?.authorization;if(typeof auth!=='string'||auth.length>8192||!/^Bearer [A-Za-z0-9._~+/-]+=*$/.test(auth)){stage('auth','missing_or_malformed');send(401,{available:false,error:'AUTH_REQUIRED'});return;}
  let member;try{member=await verifyMember(auth.slice(7));}catch{member=null;}
  if(!UUID.test(member?.id??'')||!Number.isSafeInteger(member?.expiresAt)||member.expiresAt<=now()){stage('auth','rejected');send(401,{available:false,error:'AUTH_REQUIRED'});return;}
  geometryStage='query';
  let bytes=0,chunks=[];
  try{
   for await(const part of req){const b=Buffer.from(part);bytes+=b.length;if(bytes>MAX_REQUEST)throw Error('REQUEST_BOUND');chunks.push(b);}
   let body;try{body=JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'));}catch{throw Error('REQUEST_INVALID');}finally{chunks=[];}
   if(!validBody(body)){send(400,{available:false,error:'INVALID_COURSE_LOOKUP'});return;}
   let course;
   geometryStage='identity';
   if(Object.hasOwn(body,'discoveryReceipt')){
    try{course=providerCourseFromReceipt(body.discoveryReceipt,{pinnedCA:trustedDiscoveryCA,memberId:member.id,publicId:body.courseId,now:now()});}
    catch(error){const code=['COURSE_DISCOVERY_TRUST_UNAVAILABLE','COURSE_DISCOVERY_LOCALITY_UNVERIFIED','DISCOVERY_PUBLIC_ID_UNBOUND'].includes(error?.message)?error.message:'COURSE_DISCOVERY_RECEIPT_INVALID';send(403,{available:false,error:code});return;}
    course=await resolveDynamicOSM(course);
   }else{
    course=courses.get(`${body.osmRef.type}:${body.osmRef.id}`);if(!course){send(404,{available:false,error:'COURSE_NOT_IN_TRUSTED_DIRECTORY'});return;}
   }
   matched=true;geometryStage='geometry';
   stage('course','trusted_identity_resolved');const geometry=await load(course);if(req.aborted||res.destroyed||res.writableEnded)return;
   if(isHoleOne){
    const mapping=geometry.thumbnail.holeOneMapping;if(mapping==='not-mapped'){send(404,{available:false,error:'HOLE_ONE_NOT_MAPPED'});return;}
    if(mapping==='ambiguous'){send(409,{available:false,error:'HOLE_ONE_AMBIGUOUS'});return;}
    const primary=geometry.holes.find(h=>h.number===1&&h.unique)?.features?.[0];
    const points=primary?.geometry?.type==='LineString'?primary.geometry.coordinates:primary?.geometry?.type==='Polygon'?primary.geometry.coordinates.flat():[];
    const latitudes=points.map(p=>p[1]),longitudes=points.map(p=>p[0]);const latCenter=latitudes.reduce((a,b)=>a+b,0)/Math.max(1,latitudes.length);
    const latPad=.00065,lonPad=Math.min(.004,.00065/Math.max(.25,Math.cos(latCenter*Math.PI/180)));
    const bounds={south:Math.min(...latitudes)-latPad,north:Math.max(...latitudes)+latPad,west:Math.min(...longitudes)-lonPad,east:Math.max(...longitudes)+lonPad};
    const getPoints=f=>f.geometry.type==='Point'?[f.geometry.coordinates]:f.geometry.type==='Polygon'?f.geometry.coordinates.flat():f.geometry.coordinates;
    const contextFeatures=geometry.features.filter(f=>f!==primary&&f.properties.kind!=='hole'&&getPoints(f).every(p=>p[1]>=bounds.south&&p[1]<=bounds.north&&p[0]>=bounds.west&&p[0]<=bounds.east)).slice(0,79);
    const output={schemaVersion:'soulgolf.fairwaymapper-hole-one.v1',courseId:body.courseId,osmRef:geometry.osmRef,sourceSHA256:geometry.sourceSHA256,
     sourceURL:geometry.sourceURL,attribution:geometry.attribution,license:geometry.license,fetchedAt:geometry.fetchedAt,expiresAt:geometry.expiresAt,
     holeOne:{number:1,features:[primary]},contextFeatures};
    if(Buffer.byteLength(JSON.stringify(output))>MAX_RESPONSE){send(502,{available:false,error:'GEOMETRY_RESPONSE_BOUND'});return;}
    stage('response','success');send(200,output);return;
   }
   const identityProvenance=course.dynamicIdentity?{schema:'soulgolf.dynamic-course-identity.v1',source:'STRACKA_SIGNED_DISCOVERY_RECEIPT',publicId:course.providerPublicId,
    receiptSHA256:course.discoveryReceiptSHA256,name:course.name,city:course.city,regionCode:course.regionCode,countryCode:course.countryCode}:
    {schema:directory.schema,license:directory.license,attribution:directory.attribution,sourceURL:directory.sourceURL,sourceResponseSHA256:directory.sourceResponseSHA256,fetchedAt:directory.fetchedAt,osmTimestamp:directory.osmTimestamp};
   const output={schemaVersion:FAIRWAYMAPPER_COURSE_GEOMETRY_SCHEMA,courseId:body.courseId,courseName:course.name,osmRef:geometry.osmRef,
    identityProvenance,
    sourceSHA256:geometry.sourceSHA256,sourceURL:geometry.sourceURL,attribution:geometry.attribution,license:geometry.license,osmTimestamp:geometry.osmTimestamp,
    fetchedAt:geometry.fetchedAt,expiresAt:geometry.expiresAt,thumbnail:geometry.thumbnail,holes:geometry.holes,features:geometry.features};
   if(Buffer.byteLength(JSON.stringify(output))>MAX_RESPONSE){send(502,{available:false,error:'GEOMETRY_RESPONSE_BOUND'});return;}
   stage('response','success');send(200,output);
  }catch(error){
   if(res.headersSent||res.writableEnded)return;
   const upstreamFailure=new Set(['FAIRWAYMAPPER_NETWORK_FAILURE','FAIRWAYMAPPER_UPSTREAM_UNAVAILABLE','FAIRWAYMAPPER_REQUEST_REJECTED','FAIRWAYMAPPER_RESPONSE_INVALID','UPSTREAM_BODY_TOO_LARGE','UPSTREAM_SCHEMA_INVALID','GEOMETRY_POINT_BOUND','GEOMETRY_RESPONSE_BOUND','GEOMETRY_CACHE_ENTRY_TOO_LARGE','COURSE_IDENTITY_NOT_RETURNED','COURSE_ROOT_IDENTITY_MISMATCH','OSM_IDENTITY_LOOKUP_UNAVAILABLE','OSM_IDENTITY_RESPONSE_INVALID']);
   const status=error?.status===429?429:error?.status===502?502:error?.status===503?503:
    ['REQUEST_BOUND','REQUEST_INVALID'].includes(error?.message)?400:error?.message==='COURSE_GEOMETRY_NOT_MAPPED'||error?.message==='COURSE_AREA_NOT_MAPPED'||error?.message==='OSM_IDENTITY_NOT_FOUND'?404:
    error?.message==='OSM_IDENTITY_AMBIGUOUS'||error?.message==='COURSE_AREA_AMBIGUOUS'?409:
    upstreamFailure.has(error?.message)?502:503;
   const codes=new Set(['FAIRWAYMAPPER_RATE_LIMITED','LOCAL_RATE_LIMITED','MONTHLY_PLAN_LIMIT_REACHED','FAIRWAYMAPPER_NETWORK_FAILURE','FAIRWAYMAPPER_UPSTREAM_UNAVAILABLE','FAIRWAYMAPPER_REQUEST_REJECTED','FAIRWAYMAPPER_RESPONSE_INVALID','UPSTREAM_BODY_TOO_LARGE','UPSTREAM_SCHEMA_INVALID','GEOMETRY_POINT_BOUND','GEOMETRY_RESPONSE_BOUND','GEOMETRY_CACHE_ENTRY_TOO_LARGE','GEOMETRY_CACHE_WRITE_FAILED','COURSE_IDENTITY_NOT_RETURNED','COURSE_ROOT_IDENTITY_MISMATCH','COURSE_AREA_NOT_MAPPED','COURSE_AREA_AMBIGUOUS','COURSE_GEOMETRY_NOT_MAPPED','OSM_IDENTITY_LOOKUP_UNAVAILABLE','OSM_IDENTITY_RESPONSE_INVALID','OSM_IDENTITY_NOT_FOUND','OSM_IDENTITY_AMBIGUOUS','REQUEST_BOUND','REQUEST_INVALID']);
   const code=codes.has(error?.message)?error.message:'FAIRWAYMAPPER_UNAVAILABLE';stage('response',code);
   const headers=error?.status===429?{'Retry-After':String(Math.max(1,Math.ceil((error.retryAfter??60_000)/1000)))}:{};
   send(status,{available:false,error:code},headers);
  }finally{chunks.length=0;}
 };
}

export async function prepareFairwayMapperCourseGeometryRuntime({apiKeyFile,verifyMember,directoryFile,cacheDirectory,readPrivate,pinnedCA=null}={}){
 if(typeof apiKeyFile!=='string'||!apiKeyFile.startsWith('/')||typeof readPrivate!=='function')throw Error('FAIRWAYMAPPER_KEY_FILE_REQUIRED');
 const matches=String(await readPrivate(apiKeyFile)).match(/fm_[A-Za-z0-9_-]{16,200}/g)??[];
 const key=matches.length===1?matches[0]:null;
 if(typeof key!=='string'||!/^fm_[A-Za-z0-9_-]{12,200}$/.test(key))throw Error('FAIRWAYMAPPER_KEY_INVALID');
 // The snapshot is a legacy browse/export optimization, never an identity
 // authority or a prerequisite for dynamically discovered courses. Load it
 // only when its exact reviewed digest is present; otherwise serve signed
 // discovery-backed lookups and gracefully leave the static open-data route
 // unavailable.
 let directory=null,bytes=null;
 try{
  bytes=directoryFile?Buffer.from(await readFile(directoryFile)):Buffer.from(await readFile(new URL('./fairwaymapper-course-directory.json',import.meta.url)));
  if(sha256(bytes)===FAIRWAYMAPPER_DIRECTORY_FILE_SHA256){const parsed=JSON.parse(bytes.toString('utf8'));directoryEntries(parsed);directory=parsed;}
 }catch{directory=null;}
 const expectedCacheDirectory=join(dirname(resolve(apiKeyFile)),'fairwaymapper-cache');
 const cacheStore=await createFairwayMapperDiskCache(cacheDirectory?resolve(cacheDirectory):expectedCacheDirectory);
 if(cacheStore.directory!==resolve(expectedCacheDirectory))throw Error('FAIRWAYMAPPER_CACHE_DIRECTORY_PATH_INVALID');
 const handler=createFairwayMapperCourseGeometryHandler({apiKey:key,verifyMember,directory,cacheStore,pinnedCA,
  onDiagnostic:event=>console.info('soulgolf_fairwaymapper_geometry',JSON.stringify(event))});
 let dynamicDiscoveryEnabled=false;try{if(Buffer.isBuffer(pinnedCA)){new X509Certificate(pinnedCA);dynamicDiscoveryEnabled=true;}}catch{}
 return Object.freeze({handler,route:FAIRWAYMAPPER_COURSE_GEOMETRY_PATH,openDataRoute:FAIRWAYMAPPER_OPEN_DATA_PATH,directoryCourseCount:directory?.courses?.length??0,dynamicDiscoveryEnabled,providerRequestsOnStartup:0,cacheStore});
}

export function fairwayMapperCourseGeometryQueryForTesting(course,directory){const map=directoryEntries(directory);const trusted=map.get(`${course?.osmRef?.type}:${course?.osmRef?.id}`);if(!trusted)throw Error('COURSE_NOT_IN_TRUSTED_DIRECTORY');return queryFor(trusted);}
