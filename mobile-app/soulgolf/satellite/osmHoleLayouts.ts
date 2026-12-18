import {memberOpenGolf as provider} from '../memberOpenGolf';
import {identityName} from '../canonical/src/data/courseIdentity';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import {ProviderError} from '../canonical/src/data/openGolf';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import {pointInRing} from '../canonical/src/domain/holeGeometry';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {Course} from '../canonical/src/domain/types';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {v2CatalogHoleLayouts,v2CatalogLayoutForCourse} from './v2RouteCatalog';

const endpoint='https://ovp.dresel.systems/api-na/interpreter';
const maxWays=140;
const maxResponseBytes=512*1024;
const attribution='© OpenStreetMap contributors (ODbL 1.0)';
type OsmElement={type?:string;id?:number;tags?:Record<string,unknown>;geometry?:unknown;
 bounds?:{minlat?:number;minlon?:number;maxlat?:number;maxlon?:number}};
type OsmWay={id:number;tags:Record<string,unknown>;points:MapPoint[]};
type CourseBoundary=OsmWay & {ring:number[][]};
const tagText=(value:unknown)=>typeof value==='string'?value:'';

function readElements(payload:unknown):OsmElement[] {
 const result=payload as {elements?:unknown;remark?:unknown}|null;
 if(result?.remark||!Array.isArray(result?.elements)||result.elements.length>=maxWays){
  throw new ProviderError('The mapped course response was incomplete.',502);
 }
 return result.elements;
}

function readWays(payload:unknown):OsmWay[] {
 return readElements(payload).flatMap(value=>{
  if(value?.type!=='way'||typeof value.id!=='number'||!Number.isSafeInteger(value.id)||value.id<=0||
    !value.tags||typeof value.tags!=='object'||!Array.isArray(value.geometry)||
    value.geometry.length<2||value.geometry.length>400)return [];
  const points=value.geometry.map((point:{lat?:number;lon?:number}|null)=>({
   latitude:point?.lat??NaN,longitude:point?.lon??NaN,
  }));
  return points.every(validCoordinate)?[{id:value.id,tags:value.tags,points}]:[];
 });
}

function courseBoundary(
 course:Pick<Course,'name'|'state'|'city'|'postalCode'|'location'|'osmRef'>,
 ways:readonly OsmWay[],
 requireAddress=false,
):CourseBoundary|null {
 const compareName=requireAddress?compactName:identityName;
 const names=new Set((requireAddress?osmCourseNames(course.name):[course.name]).map(compareName).filter(Boolean));
 const state=normalizeUSStateCode(course.state);
 const location=!requireAddress&&course.location&&validCoordinate(course.location)?course.location:undefined;
 const city=identityName(course.city);
 const zip=course.postalCode?.slice(0,5);
 if(!names.size||!state||(!location&&!city))return null;
 const matches=ways.flatMap(way=>{
  const {tags,points}=way;
  if(tags.leisure!=='golf_course'||!names.has(compareName(tagText(tags.name)))||
    (course.osmRef?.type==='way'&&way.id!==course.osmRef.id)||points.length<4||
    points[0].latitude!==points.at(-1)?.latitude||points[0].longitude!==points.at(-1)?.longitude)return [];
  const mappedState=normalizeUSStateCode(tagText(tags['addr:state']));
  const mappedCity=identityName(tagText(tags['addr:city']));
  const mappedZip=tagText(tags['addr:postcode']).slice(0,5);
  if((mappedState&&mappedState!==state)||(city&&mappedCity&&mappedCity!==city)||(zip&&mappedZip&&mappedZip!==zip))return [];
  const ring=points.map(point=>[point.longitude,point.latitude]);
  if(location ? points.some(point=>distanceMeters(point,location)>3000)||!pointInRing(location,ring)
    : mappedState!==state||mappedCity!==city)return [];
  return [{...way,ring}];
 });
 return matches.length===1?matches[0]:null;
}

function osmCourseNames(name:string) {
 // A directory label can spell out the facility while OSM uses a local qualifier.
 const trail=/^(.+) at (.+) executive golf trail$/i.exec(name.trim());
 return [name.trim(),...(trail?[trail[1]+' Golf Course ('+trail[2]+')']:[])].filter(Boolean);
}
const compactName=(name:string)=>identityName(name).replace(/ /g,'');

function directoryBoundaryCandidate(course:{name:string;city:string;state:string;postalCode?:string},payload:unknown) {
 const names=osmCourseNames(course.name).map(compactName);
 const matches=readElements(payload).flatMap(element=>{
  if((element?.type!=='way'&&element?.type!=='relation')||
    typeof element.id!=='number'||!Number.isSafeInteger(element.id)||element.id<=0||
    !element.bounds||element.tags?.leisure!=='golf_course'||
    normalizeUSStateCode(tagText(element.tags['addr:state']))!==course.state||
    identityName(tagText(element.tags['addr:city']))!==identityName(course.city))return [];
  const zip=tagText(element.tags['addr:postcode']).slice(0,5);
  if(zip&&course.postalCode&&zip!==course.postalCode.slice(0,5))return [];
  const {minlat:south=NaN,minlon:west=NaN,maxlat:north=NaN,maxlon:east=NaN}=element.bounds;
  const southwest={latitude:south,longitude:west},northeast={latitude:north,longitude:east};
  if(!validCoordinate(southwest)||!validCoordinate(northeast)||south>=north||west>=east||
    distanceMeters(southwest,northeast)>4500)return [];
  const facilityName=tagText(element.tags.name).trim();
  if(!facilityName)return [];
  const exact=element.type==='way'&&names.includes(compactName(facilityName));
  const words=course.name.trim().split(/\s+/);
  const facilityLength=facilityName.split(/\s+/).length;
  const layoutName=words.at(-1)?.toLowerCase()==='course'&&words.length>facilityLength+1&&
    compactName(words.slice(0,facilityLength).join(' '))===compactName(facilityName)
    ?words.slice(facilityLength,-1).join(' '):undefined;
  if(!exact&&!layoutName)return [];
  return [{id:element.id,type:element.type,bbox:[south,west,north,east].join(','),exact,layoutName,
   center:{latitude:(south+north)/2,longitude:(west+east)/2}}];
 });
 const exact=matches.filter(candidate=>candidate.exact);
 if(exact.length)return exact.length===1?exact[0]:null;
 return matches.length===1?matches[0]:null;
}

export function osmHoleLayouts(course:Course,payload:unknown):ReadonlyMap<number,OwnerExportLayout> {
 const ways=readWays(payload);
 const boundary=courseBoundary(course,ways);
 return boundary?holesInside(boundary,ways,course.holeCount):new Map();
}

function numberedOsmHole(tags:OsmWay['tags']){
 const ref=tagText(tags.ref);
 return /^([1-9]|[12][0-9]|3[0-6])$/.test(ref)?Number(ref):undefined;
}

function holesInside({ring}:CourseBoundary,ways:readonly OsmWay[],holeCount?:number) {
 return collectOsmHoles(ways.filter(way=>way.points.every(point=>pointInRing(point,ring))),tags=>{
  const number=numberedOsmHole(tags);
  return number&&(!holeCount||number<=holeCount)?number:undefined;
 });
}

function collectOsmHoles(ways:readonly OsmWay[],numberFor:(tags:OsmWay['tags'])=>number|undefined) {
 const paths=new Map<number,OwnerExportLayout>();
 const seen=new Set<number>();
 for(const way of ways){
  if(way.tags.golf!=='hole'||way.points.length>300)continue;
  const hole=numberFor(way.tags);
  if(hole===undefined)continue;
  if(seen.has(hole)){paths.delete(hole);continue;}
  seen.add(hole);
  const length=way.points.slice(1).reduce((sum,point,index)=>sum+distanceMeters(way.points[index],point),0);
  if(length<10||length>1500||distanceMeters(way.points[0],way.points[way.points.length-1])<10)continue;
  const par=Number(tagText(way.tags.par));
  paths.set(hole,{kind:'opengolf-osm',sourceHash:'osm:way:'+way.id,sourceURL:'https://www.openstreetmap.org/way/'+way.id,
   attribution,holeNumbers:[hole],paths:new Map([[hole,way.points]]),
   facts:par>=3&&par<=6&&Number.isInteger(par)?new Map([[hole,{par}]]):undefined});
 }
 return paths;
}

function namedOsmHoles(ways:readonly OsmWay[],name:string,normalize=compactName) {
 const layout=normalize(name);
 return collectOsmHoles(ways,tags=>{
  const label=/^(.+?)(?:\s*[-–—]\s*(?:hole\s*)?|\s+hole\s+)(\d{1,2})(?:\s*[-–—].*)?$/i.exec(tagText(tags.name).trim());
  if(!label||normalize(label[1])!==layout)return undefined;
  const number=Number(label[2]);
  return number>=1&&number<=18?number:undefined;
 });
}

function isCompleteLayout(holes:ReadonlyMap<number,OwnerExportLayout>,holeCount?:number) {
 return (holes.size===9||holes.size===18)&&(!holeCount||holeCount===holes.size)&&
  Array.from({length:holes.size},(_,index)=>holes.has(index+1)).every(Boolean);
}

function facilityIdentity(name:string){
 const words=name.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
 const generic=new Set(['at','and','the','golf','course','club','resort']);
 return [...new Set(words.filter(word=>!generic.has(word)))].sort().join(' ');
}

async function sharedOsmFacility(course:Course,location:MapPoint,around:string){
 const title=facilityIdentity(course.name);
 if(title.length<5)return undefined;
 const payload=await readOverpass(directoryQueryScope+
  `rel["leisure"="golf_course"]${around};out tags bb ${maxWays};`);
 const candidates=readElements(payload).filter(element=>{
  const {id,type,tags,bounds}=element;
  if(type!=='relation'||typeof id!=='number'||!Number.isSafeInteger(id)||id<=0||!tags||!bounds||
    facilityIdentity(tagText(tags.name))!==title||(course.osmRef&&
    (course.osmRef.type!=='relation'||course.osmRef.id!==id)))return false;
  const city=tagText(tags['addr:city']),state=normalizeUSStateCode(tagText(tags['addr:state']));
  if(city&&compactName(city)!==compactName(course.city)||state&&state!==normalizeUSStateCode(course.state))return false;
  const sw={latitude:bounds.minlat??NaN,longitude:bounds.minlon??NaN};
  const ne={latitude:bounds.maxlat??NaN,longitude:bounds.maxlon??NaN};
  return validCoordinate(sw)&&validCoordinate(ne)&&distanceMeters(sw,ne)<=4500&&
   (location.latitude>=sw.latitude&&location.latitude<=ne.latitude)&&
   (location.longitude>=sw.longitude&&location.longitude<=ne.longitude);
 });
 return candidates.length===1?candidates[0].id:undefined;
}

async function scorecardMatchedOsmHoles(course:Course,facility:number){
 const [scorecard,payload]=await Promise.all([
  provider.playableScorecard(course),
  readOverpass(directoryQueryScope+`rel(${facility});map_to_area->.facility;way["golf"="hole"](area.facility);out geom ${maxWays};`),
 ]);
 const card=scorecard?.tees[0];
 if(!card)return new Map<number,OwnerExportLayout>();
 return collectOsmHoles(readWays(payload),tags=>{
  const number=numberedOsmHole(tags);
  const hole=number===undefined?undefined:card.holes[number-1];
  const handicap=Number(tagText(tags.handicap));
  return hole?.number===number&&hole?.par===Number(tagText(tags.par))&&
   !!handicap&&hole.handicap===handicap?number:undefined;
 });
}

async function nearbyOsmHoleLayouts(course:Course) {
 const location=course.location;
 const state=normalizeUSStateCode(course.state);
 if(!state||!location||!validCoordinate(location))return new Map<number,OwnerExportLayout>();
 const around=`(around:1600,${location.latitude},${location.longitude})`;
 if(/\bat\b|\band\b|&/i.test(course.name)){
  const facility=await sharedOsmFacility(course,location,around).catch(()=>undefined);
  if(facility){
   const matched=await scorecardMatchedOsmHoles(course,facility);
   if(matched.size)return matched;
  }
 }
 const query=`[out:json][timeout:10][maxsize:8388608];(way["leisure"="golf_course"]${around};way["golf"="hole"]${around};);out geom ${maxWays};`;
 const ways=readWays(await readOverpass(query));
 const boundary=courseBoundary(course,ways);
 if(boundary)return holesInside(boundary,ways,course.holeCount);

 // Some resorts have a named course with no mapped perimeter. Require a
 // complete named sequence and agreement with the independently published pars.
 const name=course.name.replace(/\s+golf\s+(?:course|resort)$/i,'').trim();
 if(compactName(name).length<5)return new Map();
 let named=namedOsmHoles(ways,name);
 if(named.size&&!isCompleteLayout(named,course.holeCount)){
  // On a larger layout the last hole can fall beyond the initial search.
  const lat=location.latitude,lon=location.longitude;
  const longitudePadding=.025/Math.cos(lat*Math.PI/180);
  const bounds=[lat-.025,lon-longitudePadding,lat+.025,lon+longitudePadding].join(',');
  const payload=await readOverpass(directoryQueryScope+
   `way["golf"="hole"]["name"](${bounds});out geom ${maxWays};`);
  named=namedOsmHoles(readWays(payload),name);
 }
 if(!isCompleteLayout(named,course.holeCount))return new Map();
 const scorecard=await provider.playableScorecard(course);
 const card=scorecard?.tees[0];
 return card?.holes.length===named.size&&card.holes.every(hole=>
  named.get(hole.number)?.facts?.get(hole.number)?.par===hole.par)?named:new Map();
}

const cache=new Map<string,{expires:number;pending:Promise<ReadonlyMap<number,OwnerExportLayout>>}>();

export function readOsmHoleLayouts(courseId:string) {
 const staged=v2CatalogHoleLayouts(courseId);
 if(staged)return Promise.resolve(staged);
 const now=Date.now();
 const cached=cache.get(courseId);
 if(cached&&cached.expires>now)return cached.pending;
 cache.delete(courseId);
 const pending=(async()=>{
  const course=await provider.detail(courseId);
  if(course.id!==courseId)return new Map<number,OwnerExportLayout>();
  return nearbyOsmHoleLayouts(course);
 })();
 const entry={expires:now+600000,pending};
 cache.set(courseId,entry);
 if(cache.size>40)cache.delete(cache.keys().next().value!);
 void pending.then(paths=>{if(!paths.size)entry.expires=Date.now()+60000;},()=>{entry.expires=Date.now()+30000;});
 return pending;
}

async function readOverpass(query:string) {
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
  try{return JSON.parse(body) as unknown;}
  catch{throw new ProviderError('The public course map returned an unreadable response.',502);}
 }finally{clearTimeout(timeout);}
}

const directoryLayouts=new Map<string,{expires:number;pending:Promise<OwnerExportLayout|null>}>();

const directoryBoundaries=new Map<string,{expires:number;pending:Promise<ReturnType<typeof directoryBoundaryCandidate>>}>();
const directoryQueryScope='[out:json][timeout:8][maxsize:8388608];';

function directoryBoundaryLookup(course:DiscoveryCourse) {
 const state=normalizeUSStateCode(course.state);
 const city=course.city.trim();
 const name=course.name.trim();
 const country=course.countryCode??course.course?.countryCode??course.discoveryCountryCode;
 if(course.course?.demo||!state||!city||!name||(country&&country.trim().toUpperCase()!=='US'))return null;
 return {name,city,state,postalCode:course.zip??course.course?.postalCode};
}

function readDirectoryBoundary(lookup:NonNullable<ReturnType<typeof directoryBoundaryLookup>>) {
 const {name,city,state,postalCode}=lookup;
 const key=JSON.stringify([name,city,state,postalCode]);
 const cached=directoryBoundaries.get(key);
 if(cached&&cached.expires>Date.now())return cached.pending;
 // Match the named course within its saved locality before using its bounds
 // for imagery or requesting any nearby hole geometry.
 const filter=`["addr:city"=${JSON.stringify(city)}]["addr:state"=${JSON.stringify(state)}]["leisure"="golf_course"]`;
 const mayHaveNamedLayout=/\s+course$/i.test(name);
 const query=directoryQueryScope+
  (mayHaveNamedLayout?`(way${filter};relation${filter};);`:`way${filter};`)+`out tags bb ${maxWays};`;
 const pending=readOverpass(query).then(payload=>directoryBoundaryCandidate(lookup,payload));
 const entry={expires:Date.now()+600000,pending};
 directoryBoundaries.set(key,entry);
 if(directoryBoundaries.size>40)directoryBoundaries.delete(directoryBoundaries.keys().next().value!);
 void pending.then(boundary=>{if(!boundary)entry.expires=Date.now()+60000;},()=>{entry.expires=Date.now()+30000;});
 return pending;
}

export async function readDirectoryOsmCourseCenter(course:DiscoveryCourse):Promise<MapPoint|null> {
 const lookup=directoryBoundaryLookup(course);
 return lookup?(await readDirectoryBoundary(lookup))?.center??null:null;
}

/** Resolve a saved directory identity without depending on a scorecard provider. */
export function readDirectoryOsmCourseLayout(course:DiscoveryCourse):Promise<OwnerExportLayout|null> {
 const staged=v2CatalogLayoutForCourse(course);
 if(staged)return Promise.resolve(staged);
 const lookup=directoryBoundaryLookup(course);
 if(!lookup)return Promise.resolve(null);
 const holeCount=course.course?.holeCount;
 const identity=JSON.stringify([course.key,lookup,holeCount]);
 const cached=directoryLayouts.get(identity);
 if(cached&&cached.expires>Date.now())return cached.pending;
 const pending=(async():Promise<OwnerExportLayout|null>=>{
  const candidate=await readDirectoryBoundary(lookup).catch(()=>null);
  if(candidate?.exact){
   const ways=readWays(await readOverpass(directoryQueryScope+`(way(${candidate.id});way["golf"="hole"](${candidate.bbox}););out geom ${maxWays};`));
   const boundary=courseBoundary({...lookup,osmRef:{type:'way',id:candidate.id}},ways,true);
   if(!boundary)return null;
   return combineOsmHoles(course.key,holesInside(boundary,ways,holeCount),'way/'+boundary.id);
  }
  if(candidate?.layoutName){
   const selector=candidate.type==='relation'?'rel':'way';
   const ways=readWays(await readOverpass(directoryQueryScope+
    `${selector}(${candidate.id});map_to_area->.facility;way["golf"="hole"]["name"](area.facility)(${candidate.bbox});out geom ${maxWays};`));
   // Layout names can have the Mc/Mac surname variant within the same club.
   const layoutName=(label:string)=>compactName(label).replace(/^mac(?=[a-z]{2,})/,'mc');
   const byHole=namedOsmHoles(ways,candidate.layoutName,layoutName);
   return isCompleteLayout(byHole,holeCount)
    ?combineOsmHoles(course.key,byHole,candidate.type+'/'+candidate.id):null;
  }
  if(course.source!=='course-api')return null;
  const directoryCourse=await provider.detailForSavedCourse(course).catch(()=>null);
  if(!directoryCourse)return null;
  const byHole=await nearbyOsmHoleLayouts(directoryCourse);
  return combineOsmHoles(course.key,byHole);

 })();
 const entry={expires:Date.now()+600000,pending};
 directoryLayouts.set(identity,entry);
 if(directoryLayouts.size>40)directoryLayouts.delete(directoryLayouts.keys().next().value!);
 void pending.then(layout=>{if(!layout)entry.expires=Date.now()+60000;},()=>{entry.expires=Date.now()+30000;});
 return pending;
}

function combineOsmHoles(key:string,holes:ReadonlyMap<number,OwnerExportLayout>,boundary?:string):OwnerExportLayout|null {
 const first=holes.values().next().value;
 if(!first)return null;
 return {
  kind:'opengolf-osm',sourceHash:boundary?'osm:'+boundary.replace('/',':'):first.sourceHash,
  sourceURL:boundary?'https://www.openstreetmap.org/'+boundary:first.sourceURL,
  attribution,directoryKey:key,holeNumbers:[...holes.keys()].sort((a,b)=>a-b),
  paths:new Map([...holes.values()].flatMap(layout=>[...layout.paths])),
  facts:new Map([...holes.values()].flatMap(layout=>[...(layout.facts??[])])),
 };
}
