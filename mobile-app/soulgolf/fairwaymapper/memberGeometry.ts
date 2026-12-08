import type {Feature} from '../courseExplorer/domain/types';
import {validMapFeature} from '../courseExplorer/domain/holeGeometry';
import {canonicalDiscoveryQuery,discoverMemberCourse,traceCourseDiscovery,type DiscoveryDiagnostic,type DiscoveryGeometryBinding,type CourseDiscoveryCandidate,type CourseDiscoveryReceipt} from '../completeCourse/memberCourseDiscovery';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';

export type FairwayMapperThumbnail = Readonly<{
  courseId:string;
  directoryBound?:true;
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
const MAX_FEATURES=80,MAX_COURSE_FEATURES=1600,MAX_COORDINATES=6000;

function parseGeometryFeatures(rawFeatures:unknown,maxFeatures:number,requiredHole?:number):Feature[]|null{
  if(!Array.isArray(rawFeatures)||rawFeatures.length<1||rawFeatures.length>maxFeatures)return null;
  let coordinateCount=0;const features:Feature[]=[];
  for(const raw of rawFeatures){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    const feature=raw as Feature;
    if(feature.type!=='Feature'||!feature.properties||feature.properties.source!==SOURCE||feature.properties.license!=='ODbL-1.0'||
      (feature.properties.hole!==undefined&&(!Number.isInteger(feature.properties.hole)||feature.properties.hole<1||feature.properties.hole>36))||
      !validMapFeature(feature as Parameters<typeof validMapFeature>[0]))return null;
    const coordinates=feature.geometry.type==='Point'?[feature.geometry.coordinates]:feature.geometry.type==='LineString'?feature.geometry.coordinates:feature.geometry.coordinates.flat();
    coordinateCount+=coordinates.length;if(coordinateCount>MAX_COORDINATES)return null;
    if(requiredHole!==undefined&&feature.properties.hole!==requiredHole)return null;
    features.push(feature);
  }
  return features;
}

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
  const features=parseGeometryFeatures(thumbnail.features,MAX_FEATURES,scope==='hole-one'?1:undefined);if(!features)return null;
  // The authenticated endpoint returns a compact card thumbnail AND the full course geometry.
  // Validate both independently; never turn an unnumbered overview into an invented hole.
  const courseFeatures=row.features===undefined?undefined:parseGeometryFeatures(row.features,MAX_COURSE_FEATURES);
  if(courseFeatures===null)return null;
  return{courseId:row.courseId as string,osmRef:{type:ref!.type as OSMReference['type'],id:Number(ref!.id)},scope,holeNumber:scope==='hole-one'?1:null,holeOneMapping:mapping,features,...(courseFeatures?{courseFeatures}:{}),sourceSHA256:row.sourceSHA256 as string,fetchedAt:Number(row.fetchedAt),expiresAt:Number(row.expiresAt),attribution:row.attribution};
}

type GeometryLookup=FairwayMapperThumbnail|'locality-unverified'|null;
const memory=new Map<string,FairwayMapperThumbnail>(),inflight=new Map<string,Promise<GeometryLookup>>();
const receiptMemory=new Map<string,{receipt:CourseDiscoveryReceipt;publicId:string;expiresAt:number}>();
/** Member-authenticated geometry request. The signed discovery receipt binds the
 * selected course identity; the server resolves FairwayMapper/OSM identity.
 * No client-supplied OSM match or course-specific identity table is trusted. */
export async function loadFairwayMapperThumbnail(input:{origin:string;publishableKey:string;accessToken:string;course:DiscoveryCourse;memberId?:string;expectedPublicId?:string;candidate?:CourseDiscoveryCandidate|null;fetcher?:typeof fetch;now?:()=>number;discoveryDiagnostic?:DiscoveryDiagnostic;binding?:DiscoveryGeometryBinding|null;allowDiscovery?:boolean}):Promise<FairwayMapperThumbnail|null>{
  const {origin,publishableKey,accessToken,course}=input,now=input.now??Date.now;
  let base:URL;try{base=new URL(origin);}catch{return null;}
  if(base.protocol!=='https:'||!base.hostname||base.pathname!=='/'||base.username||base.password||base.search||base.hash||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||!accessToken)return null;
  const providerCourse=course.source==='course-api'&&course.course?.source==='STRACKA-free-discovery'?course.course:undefined;
  const providerId=typeof providerCourse?.id==='string'?providerCourse.id:null;
  if(input.expectedPublicId&&providerId&&input.expectedPublicId!==providerId)return null;
  const expected=input.expectedPublicId??providerId;
  const osmRef=course.course?.osmRef;
  const directoryId=course.course?.id;
  if(!input.expectedPublicId&&osmRef&&typeof directoryId==='string'&&['node','way','relation'].includes(osmRef.type)&&Number.isSafeInteger(osmRef.id)&&osmRef.id>0){
    const key=input.memberId?JSON.stringify([base.origin,input.memberId,directoryId,osmRef.type,osmRef.id]):null;
    const cached=key?memory.get(key):undefined;
    if(cached&&cached.expiresAt>now())return cached;
    const pending=key?inflight.get(key):undefined;
    if(pending){const result=await pending;return result==='locality-unverified'?null:result;}
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    const operation=(async()=>{
      try{
        const response=await(input.fetcher??fetch)(`${base.origin}/session5/fairwaymapper/course-geometry`,{
          method:'POST',cache:'no-store',redirect:'error',signal:controller.signal,
          headers:{apikey:publishableKey,authorization:`Bearer ${accessToken}`,accept:'application/json','content-type':'application/json'},
          body:JSON.stringify({courseId:directoryId,osmRef}),
        });
        if(!response.ok||Number(response.headers.get('content-length'))>256*1024)return null;
        const geometry=parseFairwayMapperThumbnail(await response.json(),directoryId,osmRef,now());
        if(!geometry)return null;
        const bound:FairwayMapperThumbnail={...geometry,directoryBound:true};
        if(key){memory.set(key,bound);while(memory.size>64)memory.delete(memory.keys().next().value!);}
        return bound;
      }catch{return null;}
    })();
    if(key)inflight.set(key,operation);
    try{const result=await operation;if(result)return result;}
    finally{clearTimeout(timeout);if(key&&inflight.get(key)===operation)inflight.delete(key);}
    // A selected course can still use its signed provider identity if this
    // independently validated directory reference isn't covered by the gateway.
  }
  const candidateFacts=input.candidate?.publicId===expected?input.candidate:null;
  let query:ReturnType<typeof canonicalDiscoveryQuery>;
  try{query=canonicalDiscoveryQuery({name:candidateFacts?.name??providerCourse?.name??course.name,city:candidateFacts?.city??providerCourse?.city??course.city,state:candidateFacts?.regionCode??providerCourse?.state??course.state,zip:candidateFacts?.postalCode??providerCourse?.postalCode??course.zip??course.course?.postalCode,countryCode:candidateFacts?.countryCode??providerCourse?.countryCode??course.countryCode??course.course?.countryCode??course.discoveryCountryCode??(course.source==='verified-directory'&&course.booking?'US':null),location:course.course?.location??null});}catch{return null;}
  // Nearby/Browse receipts may authorize many candidates but do not prove an exact
  // locality for this geometry request. The gateway requires an exact selected-course
  // query. Obtain that receipt, scoped to the current authenticated member.
  const queryKey=input.memberId?JSON.stringify([input.memberId,base.origin,expected,query]):null,nowValue=now();
  const loaded=queryKey?receiptMemory.get(queryKey):undefined;
  let selected=loaded&&loaded.expiresAt>nowValue?loaded:undefined;
  if(!selected&&queryKey)receiptMemory.delete(queryKey);
  const existing=input.binding;
  if(!selected&&existing&&existing.publicId===expected&&existing.expiresAt>nowValue)selected=existing;
  if(!selected&&expected&&input.memberId){
    const cached=memory.get(JSON.stringify([base.origin,input.memberId,expected]));
    if(cached&&cached.expiresAt>nowValue)return cached;
  }
  // A visible directory card may use previously bound geometry, but never takes
  // the shared signed-search slot away from an explicit course selection.
  if(!selected&&input.allowDiscovery===false)return null;
  if(!selected){
    try{const found=await traceCourseDiscovery(input.discoveryDiagnostic,'geometry_signed_course_lookup',attemptId=>discoverMemberCourse({origin:base.origin,publishableKey,accessToken,query,fetcher:input.fetcher,now,attemptId}));
      const selectedId=expected??found.suggestedPublicId,candidate=found.candidates.find(value=>value.publicId===selectedId);
      if(!candidate)return null;
      selected={publicId:candidate.publicId,receipt:found.discoveryReceipt,expiresAt:found.expiresAt};
      if(queryKey){receiptMemory.set(queryKey,selected);while(receiptMemory.size>96)receiptMemory.delete(receiptMemory.keys().next().value!);}
    }catch{return null;}
  }
  const receiptForGeometry=selected.receipt;
  const courseId=selected.publicId,key=input.memberId?JSON.stringify([base.origin,input.memberId,courseId]):null;
  if(key){
    const cached=memory.get(key);
    if(cached&&cached.expiresAt>now())return cached;
    memory.delete(key);
    const pending=inflight.get(key);if(pending){const result=await pending;return result==='locality-unverified'?null:result;}
  }
  const operation=(async()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    try{
      const response=await(input.fetcher??fetch)(`${base.origin}/session5/fairwaymapper/course-geometry`,{
        method:'POST',cache:'no-store',redirect:'error',signal:controller.signal,
        headers:{apikey:publishableKey,authorization:`Bearer ${accessToken}`,accept:'application/json','content-type':'application/json'},
        body:JSON.stringify({courseId,discoveryReceipt:receiptForGeometry}),
      });
      if(response.status===403&&existing===selected&&input.allowDiscovery!==false){
        let failure:unknown;
        try{failure=await response.json();}catch{return null;}
        if(failure&&typeof failure==='object'&&'error' in failure&&failure.error==='COURSE_DISCOVERY_LOCALITY_UNVERIFIED')
          return 'locality-unverified' as const;
      }
      if(!response.ok)return null;
      const length=Number(response.headers.get('content-length'));if(Number.isFinite(length)&&length>256*1024)return null;
      const result=parseFairwayMapperThumbnail(await response.json(),courseId,undefined,now());if(result&&key){memory.set(key,result);while(memory.size>64)memory.delete(memory.keys().next().value!);}return result;
    }catch{return null;}finally{clearTimeout(timeout);}
  })();if(key)inflight.set(key,operation);try{const result=await operation;if(result!=='locality-unverified')return result;}finally{if(key&&inflight.get(key)===operation)inflight.delete(key);}
  return loadFairwayMapperThumbnail({...input,binding:null});
}

export function clearFairwayMapperThumbnailMemoryForTests(){memory.clear();inflight.clear();receiptMemory.clear();}
