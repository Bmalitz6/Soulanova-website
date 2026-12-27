import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {identityName} from '../canonical/src/data/courseIdentity';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import {openGolfCourseId} from './openGolfHoleDiagrams';
import {pointInRing} from '../courseExplorer/domain/holeGeometry';
import {planHoleFlyover} from './holeFlyover';
import {validatedLayoutContext,type LayoutContext} from './layoutContext';
import {nearestMappedEdge} from './hazardDistances';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';

export const nationalCourseSchema='soulgolf-national-course-pack-v1';
export const nationalCourseMaxBytes=512_000;
export type NationalMapIdentity=Readonly<{name:string;city:string;state:string;postalCode:string}>;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=/^[a-f0-9]{64}$/;
type Position=readonly [longitude:number,latitude:number];
type NationalGreen=Readonly<{reference:Position;front:Position;center:Position;back:Position;tee:Position;polygon:readonly(readonly Position[])[]}>;
type NationalHole=Readonly<{number:number;osmRoute:string;path:readonly Position[];green:NationalGreen;routeSourceId:string;greenSourceId:string}>;
export type NationalCourseTee={name:string;group:'male'|'female';courseRating:number|null;slopeRating:number|null;totalYards:number;holes:{number:number;yards:number;par:number;handicap:number}[]};
export type NationalCourseScorecard={provider:'ClubScorecard';id:string;sourceURL:string;attribution:string;documentDate:string|null;tees:NationalCourseTee[]};
export type NationalCoursePack=Readonly<{
 schema:typeof nationalCourseSchema;revision:string;
 identity:Readonly<{publicCourseId:string;courseId:string;name:string;city:string;state:string;countryCode:'US';postalCode:string;physicalHoles:9|18}>;
 geometry:Readonly<{license:'ODbL-1.0';attribution:string;sourceURL:string;sources:Readonly<Record<string,{url:string;date:string|null;sha256:string|null;attribution:string}>>;holes:readonly NationalHole[]}>;
 scorecardStatus:'published'|'review-needed'|'missing';scorecard:NationalCourseScorecard|null;
}>;
export type NationalCourseReference=Readonly<{publicCourseId:string;revision:string;roundCourseId:string;geometryFallback?:true}>;
export type NationalGreenPoints=Readonly<{reference:MapPoint;front:MapPoint;center:MapPoint;back:MapPoint;tee:MapPoint}>;

const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const nonempty=(value:unknown,max=160):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const integer=(value:unknown,minimum:number,maximum:number):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=minimum&&value<=maximum;
const coordinate=(value:unknown):value is Position=>Array.isArray(value)&&value.length===2&&value.every(point=>typeof point==='number'&&Number.isFinite(point))&&Math.abs(value[0])<=180&&Math.abs(value[1])<85;
const mapPoint=([longitude,latitude]:Position):MapPoint=>({longitude,latitude});
const samePoint=(a:Position,b:Position)=>a[0]===b[0]&&a[1]===b[1];
const safeSourceURL=(value:unknown):value is string=>{if(typeof value!=='string')return false;try{const url=new URL(value);return url.protocol==='https:'&&!!url.hostname&&!url.username&&!url.password;}catch{return false;}};

function validGreen(value:unknown, path:readonly Position[]):value is NationalGreen {
 if(!record(value)||!coordinate(value.reference)||!coordinate(value.front)||!coordinate(value.center)||!coordinate(value.back)||!coordinate(value.tee)||
  !samePoint(value.reference,value.center)||!samePoint(value.tee,path[0])||!Array.isArray(value.polygon)||!value.polygon.length||
  !value.polygon.every(ring=>Array.isArray(ring)&&ring.every(coordinate)))return false;
 const polygon=(value.polygon as Position[][]).map(ring=>ring.map(mapPoint));
 if(!validatedLayoutContext('green','green',polygon,{south:-85,north:85,west:-180,east:180}))return false;
 const endpoint=mapPoint(path[path.length-1]);
 const points=[value.front,value.center,value.back].map(mapPoint);
 const rings=polygon.map(ring=>ring.map(point=>[point.longitude,point.latitude]));
 const within=(point:MapPoint)=>{
  const atEdge=(index:number)=>(nearestMappedEdge(point,polygon[index])?.yards??Infinity)<1;
  return (pointInRing(point,rings[0])||atEdge(0))&&!rings.slice(1).some((ring,index)=>pointInRing(point,ring)&&!atEdge(index+1));
 };
 return within(endpoint)&&points.every(point=>validCoordinate(point)&&distanceMeters(endpoint,point)<=150&&within(point))&&distanceMeters(points[0],points[2])>=1;
}

function validScorecard(value:unknown,identity:NationalCoursePack['identity']):value is NationalCourseScorecard {
 if(!record(value)||value.provider!=='ClubScorecard'||value.id!==identity.publicCourseId||!safeSourceURL(value.sourceURL)||
  !nonempty(value.attribution,300)||!(value.documentDate===null||typeof value.documentDate==='string'))return false;
 return validNationalCourseTees(value.tees,identity.physicalHoles);
}

export function validNationalCourseTees(tees:unknown,physicalHoles:9|18,maxStrokeIndex=physicalHoles):tees is NationalCourseTee[] {
 if(!Array.isArray(tees)||!tees.length||tees.length>40)return false;
 const keys=new Set<string>();
 return tees.every(tee=>{
  if(!record(tee)||!nonempty(tee.name,100)||!['male','female'].includes(String(tee.group))||!Array.isArray(tee.holes)||
   tee.holes.length!==physicalHoles||!integer(tee.totalYards,9,20_000)||
   !(tee.courseRating===null||typeof tee.courseRating==='number'&&tee.courseRating>=20&&tee.courseRating<=90)||
   !(tee.slopeRating===null||integer(tee.slopeRating,55,155)))return false;
  const key=tee.name.toLowerCase()+'\0'+tee.group;
  if(keys.has(key))return false;
  keys.add(key);
  const rows=tee.holes;
  return rows.every((hole,index)=>record(hole)&&hole.number===index+1&&integer(hole.yards,1,1100)&&integer(hole.par,3,6)&&integer(hole.handicap,1,maxStrokeIndex))&&
   new Set(rows.map(hole=>hole.handicap)).size===rows.length&&rows.reduce((sum,hole)=>sum+hole.yards,0)===tee.totalYards;
 });
}

/** Accept only complete, exactly numbered independent map packages. */
export function decodeNationalCoursePack(value:unknown,publicId:string):NationalCoursePack|null {
 if(!record(value)||value.schema!==nationalCourseSchema||!uuid.test(publicId)||!nonempty(value.revision,64)||!digest.test(value.revision)||!record(value.identity)||!record(value.geometry))return null;
 const identity=value.identity,geometry=value.geometry;
 if(identity.publicCourseId!==publicId||!nonempty(identity.courseId,150)||!nonempty(identity.name)||!nonempty(identity.city)||
  typeof identity.state!=='string'||!/^[A-Z]{2}$/.test(identity.state)||identity.countryCode!=='US'||typeof identity.postalCode!=='string'||
  (identity.physicalHoles!==9&&identity.physicalHoles!==18)||geometry.license!=='ODbL-1.0'||!nonempty(geometry.attribution,300)||
  !geometry.attribution.includes('OpenStreetMap')||geometry.sourceURL!=='https://www.openstreetmap.org/copyright'||
  !record(geometry.sources)||!Array.isArray(geometry.holes)||geometry.holes.length!==identity.physicalHoles)return null;
 const sources=geometry.sources;
 if(Object.keys(sources).length>64||!Object.values(sources).every(source=>record(source)&&safeSourceURL(source.url)&&
  nonempty(source.attribution,300)&&source.attribution.startsWith('ODbL-1.0')&&(source.sha256===null||typeof source.sha256==='string'&&digest.test(source.sha256))))return null;
 const routes=new Set<string>();
 for(const [index,hole] of geometry.holes.entries()){
  if(!record(hole)||hole.number!==index+1||typeof hole.osmRoute!=='string'||!/^way\/[1-9]\d*$/.test(hole.osmRoute)||routes.has(hole.osmRoute)||
   typeof hole.routeSourceId!=='string'||!Object.hasOwn(sources,hole.routeSourceId)||typeof hole.greenSourceId!=='string'||!Object.hasOwn(sources,hole.greenSourceId)||
   !Array.isArray(hole.path)||!hole.path.every(coordinate)||!planHoleFlyover(hole.path.map(mapPoint))||!validGreen(hole.green,hole.path))return null;
  routes.add(hole.osmRoute);
 }
 if(!['published','review-needed','missing'].includes(String(value.scorecardStatus)))return null;
 if(value.scorecardStatus==='published'?!validScorecard(value.scorecard,identity as NationalCoursePack['identity']):value.scorecard!==null)return null;
 return value as NationalCoursePack;
}

export function nationalPackMatchesCourse(pack:NationalCoursePack,course:DiscoveryCourse){
 const identity=pack.identity;
 return openGolfCourseId(course)?.toLowerCase()===identity.publicCourseId&&!course.course?.demo&&
  identityName(course.name)===identityName(identity.name)&&identityName(course.city)===identityName(identity.city)&&
  normalizeUSStateCode(course.state)===identity.state&&(!course.countryCode||course.countryCode.toUpperCase()==='US')&&
  (!course.zip||!identity.postalCode||course.zip.slice(0,5)===identity.postalCode.slice(0,5));
}

export function nationalMapIdentity(name:string,city:string,state:string,postalCode:string|undefined):NationalMapIdentity|undefined {
 const nameKey=identityName(name),cityKey=identityName(city),region=normalizeUSStateCode(state);
 const zip=/^\d{5}(?:-\d{4})?$/.test(postalCode??'')?postalCode?.slice(0,5):undefined;
 if(!/^[a-z0-9]{3,120}$/.test(nameKey)||!/^[a-z0-9]{1,100}$/.test(cityKey)||!region||!zip)return undefined;
 return {name:nameKey,city:cityKey,state:region,postalCode:zip};
}

export function nationalPackMatchesMapIdentity(pack:NationalCoursePack,identity:NationalMapIdentity){
 const {name,city,state,postalCode}=pack.identity;
 const candidate=nationalMapIdentity(name,city,state,postalCode);
 return candidate?.name===identity.name&&candidate.city===identity.city&&
  candidate.state===identity.state&&candidate.postalCode===identity.postalCode;
}

export function nationalCourseLayout(pack:NationalCoursePack):OwnerExportLayout {
 const paths=new Map<number,readonly MapPoint[]>(),context=new Map<number,readonly LayoutContext[]>();
 for(const hole of pack.geometry.holes){
  paths.set(hole.number,hole.path.map(mapPoint));
  context.set(hole.number,[{key:'national-green-'+hole.number,kind:'green',rings:hole.green.polygon.map(ring=>ring.map(mapPoint))}]);
 }
 return {kind:'opengolf-osm',sourceHash:pack.revision,sourceURL:pack.geometry.sourceURL,attribution:pack.geometry.attribution,
  directoryKey:'course:'+pack.identity.publicCourseId,holeNumbers:[...paths.keys()],paths,context,nationalPack:pack};
}

export function nationalGreenPoints(layout:OwnerExportLayout|null|undefined,hole:number):NationalGreenPoints|undefined {
 const green=layout?.nationalPack?.geometry.holes[hole-1];
 if(!green||green.number!==hole||layout?.ambiguousHoleNumbers?.includes(hole))return undefined;
 const {reference,front,center,back,tee}=green.green;
 return {reference:mapPoint(reference),front:mapPoint(front),center:mapPoint(center),back:mapPoint(back),tee:mapPoint(tee)};
}

export function nationalRoundReference(layout:OwnerExportLayout|undefined,roundCourseId:string|number):NationalCourseReference|undefined {
 const pack=layout?.nationalPack;
 if(!pack)return undefined;
 return {publicCourseId:pack.identity.publicCourseId,revision:pack.revision,roundCourseId:String(roundCourseId),
  ...(layout.geometryFallback?{geometryFallback:true}:{})};
}

export function validNationalRoundReference(value:unknown,roundCourseId:string|number):value is NationalCourseReference {
 return record(value)&&typeof value.publicCourseId==='string'&&uuid.test(value.publicCourseId)&&
   typeof value.revision==='string'&&digest.test(value.revision)&&value.roundCourseId===String(roundCourseId)&&
   (value.geometryFallback===undefined||value.geometryFallback===true);
}

/** Only the explicitly opted-in loopback preview is enabled in this V2 slice. */
export function nationalPreviewOrigin(mode=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE,origin=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN){
 if(mode!=='local-test'||!origin)return undefined;
 const match=/^http:\/\/(127\.0\.0\.1|localhost):([1-9]\d{0,4})$/.exec(origin);
 return match&&Number(match[2])<=65535?origin:undefined;
}

export async function fetchNationalCoursePack(origin:string,id:string,signal?:AbortSignal,fetcher:typeof fetch=fetch):Promise<NationalCoursePack|null>{
 if(!uuid.test(id)||!nationalPreviewOrigin('local-test',origin)||signal?.aborted)return null;
 const response=await fetcher(origin+'/v2/course-packs/'+id,{signal,headers:{Accept:'application/json'}});
 if(!response.ok||signal?.aborted)return null;
 const raw=await response.text();
 if(raw.length>nationalCourseMaxBytes||signal?.aborted)return null;
 try{return decodeNationalCoursePack(JSON.parse(raw),id);}catch{return null;}
}
