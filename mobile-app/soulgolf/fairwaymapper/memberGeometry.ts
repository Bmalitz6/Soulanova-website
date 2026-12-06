import type {Feature} from '../courseExplorer/domain/types';
import {validMapFeature} from '../courseExplorer/domain/holeGeometry';

export type FairwayMapperThumbnail = Readonly<{
  scope:'hole-one'|'course-overview';
  holeNumber:1|null;
  holeOneMapping:'unique'|'ambiguous'|'not-mapped';
  features:readonly Feature[];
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
export function parseFairwayMapperThumbnail(value:unknown,courseId:string,osmRef:OSMReference,now=Date.now()):FairwayMapperThumbnail|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const row=value as GeometryResponse,ref=row.osmRef as Record<string,unknown>|null,thumbnail=row.thumbnail as Record<string,unknown>|null;
  if(row.schemaVersion!=='soulgolf.fairwaymapper-course-geometry.v2'||row.courseId!==courseId||
    !ref||ref.type!==osmRef.type||ref.id!==osmRef.id||row.sourceURL!==SOURCE_URL||row.license!=='ODbL-1.0'||
    typeof row.attribution!=='string'||!row.attribution.includes('OpenStreetMap contributors')||
    typeof row.sourceSHA256!=='string'||!/^[a-f0-9]{64}$/.test(row.sourceSHA256)||
    !Number.isFinite(row.fetchedAt)||!Number.isFinite(row.expiresAt)||Number(row.fetchedAt)>now||Number(row.expiresAt)<=now||
    !thumbnail||!['hole-one','course-overview'].includes(String(thumbnail.scope))||
    !['unique','ambiguous','not-mapped'].includes(String(thumbnail.holeOneMapping))||!Array.isArray(thumbnail.features)||thumbnail.features.length<1||thumbnail.features.length>MAX_FEATURES)return null;
  const scope=thumbnail.scope as FairwayMapperThumbnail['scope'],mapping=thumbnail.holeOneMapping as FairwayMapperThumbnail['holeOneMapping'];
  if(scope==='hole-one'&&(thumbnail.holeNumber!==1||mapping!=='unique'))return null;
  if(scope==='course-overview'&&(thumbnail.holeNumber!==null||mapping==='unique'))return null;
  let coordinateCount=0;
  const features:Feature[]=[];
  for(const raw of thumbnail.features){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    const feature=raw as Feature;
    if(feature.type!=='Feature'||!feature.properties||feature.properties.source!==SOURCE||feature.properties.license!=='ODbL-1.0'||
      (feature.properties.hole!==undefined&&(!Number.isInteger(feature.properties.hole)||feature.properties.hole<1||feature.properties.hole>36))||
      !validMapFeature(feature as Parameters<typeof validMapFeature>[0]))return null;
    const coordinates=feature.geometry.type==='Point'?[feature.geometry.coordinates]:feature.geometry.type==='LineString'?[feature.geometry.coordinates]:feature.geometry.coordinates.flat();
    coordinateCount+=coordinates.length;if(coordinateCount>MAX_COORDINATES)return null;
    if(scope==='hole-one'&&feature.properties.hole!==1)return null;
    features.push(feature);
  }
  return{scope,holeNumber:scope==='hole-one'?1:null,holeOneMapping:mapping,features,sourceSHA256:row.sourceSHA256 as string,fetchedAt:Number(row.fetchedAt),expiresAt:Number(row.expiresAt),attribution:row.attribution};
}

const memory=new Map<string,FairwayMapperThumbnail>(),inflight=new Map<string,Promise<FairwayMapperThumbnail|null>>();
/** Member-authenticated request; geometry stays in memory and is bound to the directory OSM identity. */
export async function loadFairwayMapperThumbnail(input:{origin:string;publishableKey:string;accessToken:string;courseId:string;osmRef:OSMReference;fetcher?:typeof fetch;now?:()=>number}):Promise<FairwayMapperThumbnail|null>{
  const {origin,publishableKey,accessToken,courseId,osmRef}=input,now=input.now??Date.now;
  let base:URL;try{base=new URL(origin);}catch{return null;}
  if(base.protocol!=='https:'||base.origin!=='https://golf-dev.soulanova.com'||base.pathname!=='/'||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||!accessToken||!courseId||!Number.isSafeInteger(osmRef.id)||osmRef.id<=0)return null;
  const key=`${courseId}:${osmRef.type}:${osmRef.id}`,cached=memory.get(key);
  if(cached&&cached.expiresAt>now())return cached;
  memory.delete(key);
  const pending=inflight.get(key);if(pending)return pending;
  const operation=(async()=>{
    try{
      const response=await(input.fetcher??fetch)(`${base.origin}/session5/fairwaymapper/course-geometry`,{
        method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{apikey:publishableKey,authorization:`Bearer ${accessToken}`,accept:'application/json','content-type':'application/json'},
        body:JSON.stringify({courseId,osmRef}),
      });
      if(!response.ok)return null;
      const length=Number(response.headers.get('content-length'));if(Number.isFinite(length)&&length>256*1024)return null;
      const result=parseFairwayMapperThumbnail(await response.json(),courseId,osmRef,now());if(result){memory.set(key,result);while(memory.size>64)memory.delete(memory.keys().next().value!);}return result;
    }catch{return null;}
  })();inflight.set(key,operation);try{return await operation;}finally{inflight.delete(key);}
}

export function clearFairwayMapperThumbnailMemoryForTests(){memory.clear();inflight.clear();}
