import {memberOpenGolf as provider} from '../memberOpenGolf';
import {identityName} from '../canonical/src/data/courseIdentity';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import {ProviderError} from '../canonical/src/data/openGolf';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import {pointInRing} from '../canonical/src/domain/holeGeometry';
import type {Course} from '../canonical/src/domain/types';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';

const endpoint='https://ovp.dresel.systems/api-na/interpreter';
const maxWays=140;
const maxResponseBytes=512*1024;
const attribution='© OpenStreetMap contributors (ODbL 1.0)';
type OsmWay={id:number;tags:Record<string,unknown>;points:MapPoint[]};
const tagText=(value:unknown)=>typeof value==='string'?value:'';

function readWays(payload:unknown):OsmWay[] {
 const result=payload as {elements?:unknown;remark?:unknown}|null;
 if(result?.remark||!Array.isArray(result?.elements)||result.elements.length>=maxWays){
  throw new ProviderError('The mapped course response was incomplete.',502);
 }
 return result.elements.flatMap(value=>{
  if(value?.type!=='way'||!Number.isSafeInteger(value.id)||value.id<=0||
    !value.tags||typeof value.tags!=='object'||!Array.isArray(value.geometry)||
    value.geometry.length<2||value.geometry.length>400)return [];
  const points=value.geometry.map((point:{lat?:number;lon?:number}|null)=>({
   latitude:point?.lat??NaN,longitude:point?.lon??NaN,
  }));
  return points.every(validCoordinate)?[{id:value.id,tags:value.tags,points}]:[];
 });
}

export function osmHoleLayouts(course:Course,payload:unknown):ReadonlyMap<number,OwnerExportLayout> {
 const ways=readWays(payload);
 const name=identityName(course.name);
 const state=normalizeUSStateCode(course.state);
 const location=course.location;
 const city=identityName(course.city);
 const zip=course.postalCode?.slice(0,5);
 if(!name||!state||!location||!validCoordinate(location))return new Map();
 const boundaries=ways.flatMap(way=>{
  const {tags,points}=way;
  if(tags.leisure!=='golf_course'||typeof tags.name!=='string'||identityName(tags.name)!==name||
    course.osmRef?.type==='way'&&way.id!==course.osmRef.id||points.length<4||
    points[0].latitude!==points.at(-1)?.latitude||points[0].longitude!==points.at(-1)?.longitude)return [];
  const mappedState=normalizeUSStateCode(tagText(tags['addr:state']));
  const mappedCity=identityName(tagText(tags['addr:city']));
  const mappedZip=tagText(tags['addr:postcode']).slice(0,5);
  if(mappedState&&mappedState!==state||city&&mappedCity&&mappedCity!==city||zip&&mappedZip&&mappedZip!==zip||
    points.some(point=>distanceMeters(point,location)>3000))return [];
  const ring=points.map(point=>[point.longitude,point.latitude]);
  return pointInRing(location,ring)?[{id:way.id,ring}]:[];
 });
 if(boundaries.length!==1)return new Map();
 const [{ring}]=boundaries;
 const paths=new Map<number,OwnerExportLayout>();
 const seen=new Set<number>();
 for(const way of ways){
  const ref=tagText(way.tags.ref);
  if(way.tags.golf!=='hole'||!/^([1-9]|[12][0-9]|3[0-6])$/.test(ref)||
    way.points.length>300||!way.points.every(point=>pointInRing(point,ring)))continue;
  const hole=Number(ref);
  if(course.holeCount&&hole>course.holeCount)continue;
  if(seen.has(hole)){paths.delete(hole);continue;}
  seen.add(hole);
  const length=way.points.slice(1).reduce((sum,point,index)=>sum+distanceMeters(way.points[index],point),0);
  if(length<10||length>1500||distanceMeters(way.points[0],way.points[way.points.length-1])<10)continue;
  paths.set(hole,{kind:'opengolf-osm',sourceHash:'osm:way:'+way.id,sourceURL:'https://www.openstreetmap.org/way/'+way.id,
   attribution,holeNumbers:[hole],paths:new Map([[hole,way.points]])});
 }
 return paths;
}

const cache=new Map<string,{expires:number;pending:Promise<ReadonlyMap<number,OwnerExportLayout>>}>();

export function readOsmHoleLayouts(courseId:string) {
 const now=Date.now();
 const cached=cache.get(courseId);
 if(cached&&cached.expires>now)return cached.pending;
 cache.delete(courseId);
 const pending=(async()=>{
  const course=await provider.detail(courseId);
  const location=course.location;
  if(course.id!==courseId||!normalizeUSStateCode(course.state)||!location||!validCoordinate(location))return new Map();
  const around=`(around:1600,${location.latitude},${location.longitude})`;
  const query=`[out:json][timeout:10][maxsize:8388608];(way["leisure"="golf_course"]${around};way["golf"="hole"]${around};);out geom ${maxWays};`;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),6500);
  try{
   const response=await fetch(endpoint+'?'+new URLSearchParams({data:query}),{
    signal:controller.signal,headers:{Accept:'application/json','User-Agent':'Soulanova-SoulGolf/1.0'},
   });
   if(!response.ok)throw new ProviderError('The public course map could not be loaded.',response.status);
   if(Number(response.headers.get('content-length'))>maxResponseBytes)throw new ProviderError('The mapped course response was too large.',502);
   const body=await response.text();
   if(body.length>maxResponseBytes)throw new ProviderError('The mapped course response was too large.',502);
   return osmHoleLayouts(course,JSON.parse(body));
  }finally{clearTimeout(timeout);}
 })();
 const entry={expires:now+600000,pending};
 cache.set(courseId,entry);
 if(cache.size>40)cache.delete(cache.keys().next().value!);
 void pending.then(paths=>{if(!paths.size)entry.expires=Date.now()+60000;},()=>{entry.expires=Date.now()+30000;});
 return pending;
}
