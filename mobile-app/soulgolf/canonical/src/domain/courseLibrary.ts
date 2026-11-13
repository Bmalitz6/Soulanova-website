import type {Course,Feature,Geometry} from './types.ts';
export const DEVICE_CACHE_MAX_MS=365*24*60*60*1000;
export type Provenance={provider:string;recordId:string;version:string;attribution:string;license:string;fetchedAt:number;expiresAt:number;audience:'private-testing';coordinateSystem:'EPSG:4326';distanceUnit:'yd'|'m'};
export type CourseRecord={course:Course;provenance:Provenance};
export type CacheEnvelope={schema:1;record:CourseRecord;checksum:string};
export function mappingCoverage(course:Course){return {holes:course.holes.length,paths:course.holes.filter(h=>h.features.some(f=>f.geometry.type==='LineString')).length,greens:course.holes.filter(h=>h.features.some(f=>f.properties.kind==='green')).length,pars:course.holes.filter(h=>h.par!==undefined).length,teeSets:course.tees.length};}
export function cacheState(p:Provenance,now=Date.now()):'fresh'|'expired'|'invalid'{if(!Number.isFinite(p.fetchedAt)||!Number.isFinite(p.expiresAt)||p.expiresAt<=p.fetchedAt||p.expiresAt-p.fetchedAt>DEVICE_CACHE_MAX_MS||p.fetchedAt>now)return'invalid';return now>=p.expiresAt?'expired':'fresh';}
function obj(x:unknown):Record<string,unknown>{if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('Expected object');return x as Record<string,unknown>;}
function text(x:unknown){if(typeof x!=='string'||!x.trim())throw new Error('Required source field missing');return x;}
function numeric(x:unknown){if(typeof x!=='number'||!Number.isFinite(x))throw new Error('Expected finite numeric field');return x;}
function coordinate(x:unknown):number[]{if(!Array.isArray(x)||x.length!==2||x.some(v=>typeof v!=='number'||!Number.isFinite(v))||Math.abs(x[0])>180||Math.abs(x[1])>90)throw new Error('Invalid WGS84 longitude/latitude');return x;}
export function validGeometry(x:unknown):Geometry{const g=obj(x);if(g.type==='Point')return {type:'Point',coordinates:coordinate(g.coordinates)};
 if(g.type==='LineString'){if(!Array.isArray(g.coordinates)||g.coordinates.length<2)throw new Error('Line needs two coordinates');return {type:'LineString',coordinates:g.coordinates.map(coordinate)};}
 if(g.type==='Polygon'){if(!Array.isArray(g.coordinates)||!g.coordinates.length)throw new Error('Missing rings');const rings=g.coordinates.map(r=>{if(!Array.isArray(r)||r.length<4)throw new Error('Invalid polygon ring');const points=r.map(coordinate);if(points[0][0]!==points.at(-1)![0]||points[0][1]!==points.at(-1)![1])throw new Error('Unclosed polygon');return points;});return {type:'Polygon',coordinates:rings};}throw new Error('Unsupported geometry');}
// This is SoulGolf's STAGING CONTRACT, not a claim about Golf Intelligence's live DTO.
// A reviewed server mapper must create it after actual provider field definitions are established.
export function normalizeStagedCourse(input:unknown,now=Date.now()):CourseRecord{
 const root=obj(input),meta=obj(root.provenance);if(root.schema!=='soulgolf-course-staging-1'||meta.coordinateSystem!=='EPSG:4326'||!['yd','m'].includes(String(meta.distanceUnit))||meta.audience!=='private-testing')throw new Error('Unsupported staging contract');
 const provenance:Provenance={provider:text(meta.provider),recordId:text(meta.recordId),version:text(meta.version),attribution:text(meta.attribution),license:text(meta.license),fetchedAt:numeric(meta.fetchedAt),expiresAt:numeric(meta.expiresAt),coordinateSystem:'EPSG:4326',distanceUnit:meta.distanceUnit as 'yd'|'m',audience:'private-testing'};
 if(cacheState(provenance,now)!=='fresh')throw new Error('Expired/invalid licensed cache');
 const c=obj(root.course);if(typeof c.demo!=='boolean'||!Array.isArray(c.holes)||!Array.isArray(c.tees))throw new Error('Invalid course');
 const teeNames=c.tees.map(t=>text(obj(t).name));if(new Set(teeNames).size!==teeNames.length)throw new Error('Duplicate tee identity');
 const seen=new Set<number>();const holes=c.holes.map(raw=>{const h=obj(raw);const number=numeric(h.number);if(!Number.isInteger(number)||number<1||number>18||seen.has(number))throw new Error('Invalid/duplicate hole identity');seen.add(number);
 const par=h.par===undefined?undefined:numeric(h.par);if(par!==undefined&&(!Number.isInteger(par)||par<3||par>6))throw new Error('Invalid par');
 const strokeIndex=h.strokeIndex===undefined?undefined:numeric(h.strokeIndex);if(strokeIndex!==undefined&&(!Number.isInteger(strokeIndex)||strokeIndex<1||strokeIndex>18))throw new Error('Invalid stroke index');
 const teeYardages:Record<string,number>={};if(h.teeDistances!==undefined)for(const [tee,d]of Object.entries(obj(h.teeDistances))){if(!teeNames.includes(tee)||typeof d!=='number'||!Number.isFinite(d)||d<=0||d*(provenance.distanceUnit==='m'?1/.9144:1)>1500)throw new Error('Invalid tee distance');teeYardages[tee]=provenance.distanceUnit==='m'?d/.9144:d;}
 if(!Array.isArray(h.features))throw new Error('Missing feature array');
 const features:Feature[]=h.features.map(rawFeature=>{const f=obj(rawFeature);if(f.hole!==number)throw new Error('Unverified feature membership');const kind=text(f.kind);if(!['tee','green','fairway','bunker','water','hole'].includes(kind))throw new Error('Unknown mapped feature');return {type:'Feature',geometry:validGeometry(f.geometry),properties:{kind,hole:number,sourceId:text(f.sourceId),source:provenance.provider,license:provenance.license}};});
 return {number,par,strokeIndex,teeYardages:Object.keys(teeYardages).length?teeYardages:undefined,features};});
 const tees=c.tees.map(t=>({name:text(obj(t).name)}));
 const course:Course={id:`${provenance.provider}:${provenance.recordId}`,name:text(c.name),city:typeof c.city==='string'?c.city:'',state:typeof c.state==='string'?c.state:'',postalCode:typeof c.postalCode==='string'?c.postalCode:undefined,holes,tees,holeCount:holes.length||undefined,source:provenance.attribution,demo:c.demo};
 if(c.location!==undefined){const xy=coordinate(c.location);course.location={longitude:xy[0],latitude:xy[1]};course.locationSource=provenance.provider;}
 // Green targets deliberately absent: polygons alone do not establish target accuracy.
 return {course,provenance};
}
export function libraryMatches(c:Course,query:string){const q=query.trim().toLowerCase();return !q||`${c.name} ${c.city} ${c.state} ${c.postalCode??''}`.toLowerCase().includes(q);}
export function uniqueCourses(courses:Course[]){return [...new Map(courses.map(c=>[c.id,c])).values()];}
// Missing course counts are not inferred from sparse hole records.
export function eligibleRoundCounts(course:Course):(9|18)[]{return ([9,18]as const).filter(n=>course.holeCount===undefined||course.holeCount>=n);}
