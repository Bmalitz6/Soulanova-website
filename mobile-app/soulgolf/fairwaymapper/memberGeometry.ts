import type {Feature} from '../courseExplorer/domain/types';
import {validMapFeature} from '../courseExplorer/domain/holeGeometry';
import {newCourseRequestId,parseMemberCourseDiscovery,type DiscoveryGeometryBinding} from '../completeCourse/memberCourseDiscovery';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';

export type FairwayMapperThumbnail = Readonly<{
  courseId:string;
  directoryBound?:true;
  diagnosticAttemptId?:string;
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

export type GeometryDiagnostic=(stage:'course_geometry_started'|'course_geometry_returned'|'course_geometry_failed'|'course_geometry_rendered'|'course_overview_camera'|'course_overview_availability'|'course_overview_mount'|'course_overview_imagery'|'round_score_entry_checked'|'round_score_binding_checked',code:string,details?:{attemptId?:string;httpStatus?:number;operation?:string})=>void;

const memory=new Map<string,FairwayMapperThumbnail>();
const inflight=new Map<string,Promise<FairwayMapperThumbnail|null>>();

const serviceErrors=new Set([
  'auth_required','secure_request_required','invalid_course_lookup','course_not_in_trusted_directory',
  'course_discovery_trust_unavailable','course_discovery_locality_unverified','discovery_public_id_unbound',
  'course_discovery_receipt_invalid','osm_identity_lookup_unavailable','osm_identity_response_invalid',
  'osm_identity_not_found','osm_identity_ambiguous','course_identity_not_returned','course_root_identity_mismatch',
  'course_area_not_mapped','course_area_ambiguous','course_geometry_not_mapped','geometry_cache_write_failed',
  'fairwaymapper_rate_limited','local_rate_limited','monthly_plan_limit_reached','fairwaymapper_unavailable',
]);
type GeometryInput={origin:string;publishableKey:string;accessToken:string;course:DiscoveryCourse;memberId?:string;
 expectedPublicId?:string;fetcher?:typeof fetch;now?:()=>number;binding?:DiscoveryGeometryBinding|null;diagnostic?:GeometryDiagnostic};

/** Geometry reuses the selected receipt or a directory OSM reference. It never
 * starts signed course discovery. The geometry gateway validates either binding. */
export async function loadFairwayMapperThumbnail(input:GeometryInput):Promise<FairwayMapperThumbnail|null>{
  const {origin,publishableKey,accessToken,course}=input,now=input.now??Date.now;
  const attemptId=input.diagnostic?newCourseRequestId():undefined;
  const record=(stage:Parameters<GeometryDiagnostic>[0],code:string,httpStatus?:number)=>{
    try{input.diagnostic?.(stage,code,{attemptId,httpStatus});}catch{}
  };
  let base:URL;
  try{base=new URL(origin);}catch{record('course_geometry_failed','geometry_local_configuration');return null;}
  if(base.protocol!=='https:'||!base.hostname||base.pathname!=='/'||base.username||base.password||base.search||base.hash||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||!accessToken){
    record('course_geometry_failed','geometry_local_configuration');return null;
  }

  const listed=course.course;
  const providerId=listed?.source==='STRACKA-free-discovery'&&typeof listed.id==='string'?listed.id:undefined;
  if(input.expectedPublicId&&providerId&&input.expectedPublicId!==providerId){
    record('course_geometry_failed','geometry_local_identity_mismatch');return null;
  }
  const expected=input.expectedPublicId??providerId??input.binding?.publicId;
  let binding=input.binding;
  if(expected&&(!binding||binding.publicId!==expected||binding.expiresAt<=now())&&listed){
    const attached=(listed as typeof listed&{memberCourseDiscovery?:unknown}).memberCourseDiscovery;
    if(attached)try{
      const verified=parseMemberCourseDiscovery(attached,now());
      if(verified.candidates.some(candidate=>candidate.publicId===expected))
        binding={publicId:expected,receipt:verified.discoveryReceipt,expiresAt:verified.expiresAt};
    }catch{/* The directory geometry path is independent of an expired receipt. */}
  }
  const signed=!!expected&&binding?.publicId===expected&&binding.expiresAt>now();
  const ref=listed?.osmRef;
  const osmRef=ref&&['node','way','relation'].includes(ref.type)&&Number.isSafeInteger(ref.id)&&ref.id>0?ref:undefined;
  const directoryId=typeof listed?.id==='string'||(typeof listed?.id==='number'&&Number.isSafeInteger(listed.id))?String(listed.id):undefined;
  const directoryBody=directoryId&&osmRef?{courseId:directoryId,osmRef}:null;
  if(!signed&&!directoryBody){record('course_geometry_failed','geometry_no_verified_binding');return null;}

  const fetchGeometry=async(body:{courseId:string;osmRef?:OSMReference;discoveryReceipt?:DiscoveryGeometryBinding['receipt']}):Promise<FairwayMapperThumbnail|null>=>{
    const id=input.diagnostic?newCourseRequestId():undefined;
    const emit=(stage:Parameters<GeometryDiagnostic>[0],code:string,httpStatus?:number)=>{
      try{input.diagnostic?.(stage,code,{attemptId:id,httpStatus});}catch{}
    };
    const key=input.memberId?JSON.stringify([base.origin,input.memberId,body.courseId,body.osmRef?.type,body.osmRef?.id]):null;
    if(key){
      const cached=memory.get(key);
      if(cached&&cached.expiresAt>now())return cached;
      memory.delete(key);
      const pending=inflight.get(key);if(pending)return pending;
    }
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),25_000);
    const request=(async()=>{
      emit('course_geometry_started',body.osmRef?'geometry_directory_request':'geometry_receipt_request');
      let httpStatus:number|undefined;
      try{
        const response=await(input.fetcher??fetch)(`${base.origin}/session5/fairwaymapper/course-geometry`,{
          method:'POST',cache:'no-store',redirect:'error',signal:controller.signal,
          headers:{apikey:publishableKey,authorization:`Bearer ${accessToken}`,accept:'application/json','content-type':'application/json',
            ...(id?{'x-soulgolf-geometry-attempt':id}:{})},body:JSON.stringify(body),
        });
        httpStatus=response.status;
        if(Number(response.headers.get('content-length'))>256*1024){emit('course_geometry_failed','geometry_response_bound',httpStatus);return null;}
        const payload=await response.json();
        if(!response.ok){
          const code=typeof payload?.error==='string'?payload.error.toLowerCase():'';
          emit('course_geometry_failed',serviceErrors.has(code)?code:'geometry_http_error',httpStatus);
          return null;
        }
        const geometry=parseFairwayMapperThumbnail(payload,body.courseId,body.osmRef,now());
        if(!geometry){emit('course_geometry_failed','geometry_response_rejected',httpStatus);return null;}
        const bound:FairwayMapperThumbnail={...geometry,...(body.osmRef?{directoryBound:true as const}:{}),...(id?{diagnosticAttemptId:id}:{})};
        emit('course_geometry_returned',geometry.scope==='hole-one'?'geometry_hole_one_received':'geometry_overview_received',httpStatus);
        if(key){memory.set(key,bound);while(memory.size>64)memory.delete(memory.keys().next().value!);}
        return bound;
      }catch{
        emit('course_geometry_failed',httpStatus?'geometry_response_rejected':'geometry_transport_failed',httpStatus);
        return null;
      }finally{clearTimeout(timeout);}
    })();
    if(key)inflight.set(key,request);
    try{return await request;}finally{if(key&&inflight.get(key)===request)inflight.delete(key);}
  };
  if(signed&&expected&&binding){
    const selected=await fetchGeometry({courseId:expected,discoveryReceipt:binding.receipt});
    if(selected)return selected;
  }
  return directoryBody?fetchGeometry(directoryBody):null;
}

export function clearFairwayMapperThumbnailMemoryForTests(){memory.clear();inflight.clear();}
