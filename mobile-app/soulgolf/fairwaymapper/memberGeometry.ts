import type {Feature} from '../courseExplorer/domain/types';
import {validMapFeature} from '../courseExplorer/domain/holeGeometry';
import {canonicalDiscoveryQuery,discoverMemberCourse,parseMemberCourseDiscovery,type CourseDiscoveryReceipt} from '../completeCourse/memberCourseDiscovery';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';

export type FairwayMapperThumbnail = Readonly<{
  courseId:string;
  osmRef:OSMReference;
  scope:'hole-one'|'course-overview';
  holeNumber:1|null;
  holeOneMapping:'unique'|'ambiguous'|'not-mapped';
  features:readonly Feature[];
  courseFeatures?:readonly Feature[];
  sourceSHA256:string;
  fetchedAt:number;
  expiresAt:number;
  attribution:string;
}>;
export type OSMReference=Readonly<{type:'node'|'way'|'relation';id:number}>;
type GeometryResponse=Record<string,unknown>;

const SOURCE='FairwayMapper / OpenStreetMap';
const SOURCE_URL='https://api.fairwaymapper.com/api/interpreter';
const MAX_FEATURES=80,MAX_COORDINATES=6000;

/** Validate the authenticated v2 route response before any geometry reaches a renderer. */
export function parseFairwayMapperThumbnail(value:unknown,courseId:string,expectedOSM?:OSMReference,now=Date.now()):FairwayMapperThumbnail|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const row=value as GeometryResponse,ref=row.osmRef as Record<string,unknown>|null,thumbnail=row.thumbnail as Record<string,unknown>|null;
  const validRef=!!ref&&['node','way','relation'].includes(String(ref.type))&&Number.isSafeInteger(ref.id)&&Number(ref.id)>0;
  if(row.schemaVersion!=='soulgolf.fairwaymapper-course-geometry.v2'||row.courseId!==courseId||
    !validRef||(expectedOSM&&(ref!.type!==expectedOSM.type||ref!.id!==expectedOSM.id))||row.sourceURL!==SOURCE_URL||row.license!=='ODbL-1.0'||
    typeof row.attribution!=='string'||!row.attribution.includes('OpenStreetMap contributors')||
    typeof row.sourceSHA256!=='string'||!/^[a-f0-9]{64}$/.test(row.sourceSHA256)||
    !Number.isFinite(row.fetchedAt)||!Number.isFinite(row.expiresAt)||Number(row.fetchedAt)>now||Number(row.expiresAt)<=now||
    !thumbnail||!['hole-one','course-overview'].includes(String(thumbnail.scope))||
    !['unique','ambiguous','not-mapped'].includes(String(thumbnail.holeOneMapping))||!Array.isArray(thumbnail.features)||thumbnail.features.length<1||thumbnail.features.length>MAX_FEATURES)return null;
  const scope=thumbnail.scope as FairwayMapperThumbnail['scope'],mapping=thumbnail.holeOneMapping as FairwayMapperThumbnail['holeOneMapping'];
  if(scope==='hole-one'&&(thumbnail.holeNumber!==1||mapping!=='unique'))return null;
  if(scope==='course-overview'&&(thumbnail.holeNumber!==null||mapping==='unique'))return null;
  const features=parseGeometryFeatures(thumbnail.features,scope==='hole-one'?1:undefined);
  if(!features)return null;
  const courseFeatures=Array.isArray(row.features)&&row.features.length<=1600?parseGeometryFeatures(row.features):null;
  return{courseId:row.courseId as string,osmRef:{type:ref!.type as OSMReference['type'],id:Number(ref!.id)},scope,holeNumber:scope==='hole-one'?1:null,holeOneMapping:mapping,features,...(courseFeatures?{courseFeatures}:{}),sourceSHA256:row.sourceSHA256 as string,fetchedAt:Number(row.fetchedAt),expiresAt:Number(row.expiresAt),attribution:row.attribution};
}

function parseGeometryFeatures(rawFeatures:unknown[],expectedHole?:number):Feature[]|null{
  let coordinateCount=0;
  const features:Feature[]=[];
  for(const raw of rawFeatures){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    const feature=raw as Feature;
    if(feature.type!=='Feature'||!feature.properties||feature.properties.source!==SOURCE||feature.properties.license!=='ODbL-1.0'||
      (feature.properties.hole!==undefined&&(!Number.isInteger(feature.properties.hole)||feature.properties.hole<1||feature.properties.hole>36))||
      !validMapFeature(feature as Parameters<typeof validMapFeature>[0]))return null;
    const coordinates=feature.geometry.type==='Point'?[feature.geometry.coordinates]:feature.geometry.type==='LineString'?feature.geometry.coordinates:feature.geometry.coordinates.flat();
    coordinateCount+=coordinates.length;
    if(coordinateCount>MAX_COORDINATES||(expectedHole!==undefined&&feature.properties.hole!==expectedHole))return null;
    features.push(feature);
  }
  return features.length?features:null;
}

const memory=new Map<string,FairwayMapperThumbnail>(),inflight=new Map<string,Promise<FairwayMapperThumbnail|null>>();
export type FairwayMapperDiscoveryBinding=Readonly<{receipt:CourseDiscoveryReceipt;publicId:string;expiresAt:number}>;
/** Member-authenticated geometry request. The signed discovery receipt binds the
 * selected course identity; the server resolves FairwayMapper/OSM identity.
 * No client-supplied OSM match or course-specific identity table is trusted. */
export async function loadFairwayMapperThumbnail(input:{origin:string;publishableKey:string;accessToken:string;course:DiscoveryCourse;memberScope?:string;expectedPublicId?:string;selection?:FairwayMapperDiscoveryBinding|null;fetcher?:typeof fetch;now?:()=>number}):Promise<FairwayMapperThumbnail|null>{
  const {origin,publishableKey,accessToken,course}=input,now=input.now??Date.now;
  let base:URL;try{base=new URL(origin);}catch{return null;}
  if(base.protocol!=='https:'||!base.hostname||base.pathname!=='/'||base.username||base.password||base.search||base.hash||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||!accessToken)return null;
  let query:ReturnType<typeof canonicalDiscoveryQuery>;try{query=canonicalDiscoveryQuery({name:course.name,city:course.city,state:course.state,zip:course.zip??course.course?.postalCode,countryCode:course.countryCode??course.course?.countryCode??(course.source==='verified-directory'&&course.state?'US':null),location:course.course?.location??null});}catch{return null;}
  const nowValue=now(),expected=input.expectedPublicId??input.selection?.publicId;
  let selected=input.selection;
  if(selected&&(selected.expiresAt<=nowValue||selected.publicId!==expected))selected=null;
  const attached=(course.course as (DiscoveryCourse['course']&{memberCourseDiscovery?:unknown})|undefined)?.memberCourseDiscovery;
  if(!selected&&attached){
    try{
      const found=parseMemberCourseDiscovery(attached,nowValue);
      const providerId=expected??(typeof course.course?.id==='string'?course.course.id:null);
      if(found.candidates.some(value=>value.publicId===providerId)&&providerId)selected={publicId:providerId,receipt:found.discoveryReceipt,expiresAt:found.expiresAt};
    }catch{/* A fresh discovery response must establish the identity. */}
  }
  if(!selected){
    try{
      const found=await discoverMemberCourse({origin:base.origin,publishableKey,accessToken,query,fetcher:input.fetcher,now});
      const candidate=found.candidates.find(value=>value.publicId===(expected??found.suggestedPublicId));
      if(!candidate)return null;
      selected={publicId:candidate.publicId,receipt:found.discoveryReceipt,expiresAt:found.expiresAt};
    }catch{return null;}
  }
  const courseId=selected.publicId,key=input.memberScope?JSON.stringify([base.origin,input.memberScope,courseId]):null;
  if(key){
    const cached=memory.get(key);
    if(cached&&cached.expiresAt>now())return cached;
    memory.delete(key);
    const pending=inflight.get(key);if(pending)return pending;
  }
  const receipt=selected.receipt;
  const operation=(async()=>{
    try{
      const response=await(input.fetcher??fetch)(`${base.origin}/session5/fairwaymapper/course-geometry`,{
        method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{apikey:publishableKey,authorization:`Bearer ${accessToken}`,accept:'application/json','content-type':'application/json'},
        body:JSON.stringify({courseId,discoveryReceipt:receipt}),
      });
      if(!response.ok)return null;
      const length=Number(response.headers.get('content-length'));if(Number.isFinite(length)&&length>256*1024)return null;
      const result=parseFairwayMapperThumbnail(await response.json(),courseId,undefined,now());if(result&&key){memory.set(key,result);while(memory.size>64)memory.delete(memory.keys().next().value!);}return result;
    }catch{return null;}
  })();if(key)inflight.set(key,operation);try{return await operation;}finally{if(key&&inflight.get(key)===operation)inflight.delete(key);}
}

export function clearFairwayMapperThumbnailMemoryForTests(){memory.clear();inflight.clear();}
