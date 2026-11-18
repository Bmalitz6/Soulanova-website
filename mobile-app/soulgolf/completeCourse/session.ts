// Bound full-course RAM consumer. No network/storage/logging, no automatic retries or guessed tee selection.
import {decodeGPSBytes,LIMITS,utf8,record} from '../outlinesV1/decode';
import type {CompleteCoursePolicyV1,CompleteCourseEnvelopeV1} from './contracts/complete-course-wire-v1';
import {distanceMeters,fixIssue} from '../canonical/src/domain/golf';
import type {Fix} from '../canonical/src/domain/types';
import type {MapPoint} from '../satellite/model';
export type SourceId=string|number;
export type CompleteAuthority={policy:CompleteCoursePolicyV1;policySHA256:string;envelope:CompleteCourseEnvelopeV1};
export type CompleteChain={key:string;kind:string;points:readonly MapPoint[]};
export type PointRole='tee-reference'|'approach-reference'|'green-reference'|'green-front'|'green-center'|'green-back'|'tee'|'approach';
export type CompleteTarget={role:PointRole;point:MapPoint};
type CardHole={sourceIndex:number;id:number;number:number;par:number|null;allocation:number|null;cardDistance:number|null;tee:MapPoint|null;approach:MapPoint|null;green:MapPoint|null};
type TeeCard={id:SourceId;name:string;rating:number|null;slope:number|null;cardDistance:number|null;sourceIndex:number;holes:readonly CardHole[]};
type CourseCard={id:SourceId;name:string;sourceIndex:number;tees:readonly TeeCard[]};
export type CompleteHoleView=Readonly<{publicId:string;courseName:string;courseId:SourceId|null;teeId:SourceId|null;holeId:number|null;holeNumber:number;par:number|null;allocation:number|null;cardDistance:number|null;distanceUnit:'provider-unconfirmed';tee:MapPoint|null;approach:MapPoint|null;green:MapPoint|null;referenceSources:Readonly<{tee:string|null;approach:string|null;green:string|null}>;referenceProvenance:'selected-tee-scorecard'|'root-scorecard'|'unavailable';chains:readonly CompleteChain[];courseChoices:readonly {id:SourceId;name:string}[];teeChoices:readonly {id:SourceId;name:string;rating:number|null;slope:number|null;cardDistance:number|null}[];selectedTee:Readonly<{rating:number|null;slope:number|null;cardDistance:number|null}>|null;holeNumbers:readonly number[];fetchedAt:number;displayUntil:number;referenceDisplayReviewed:true;liveDistances:true;frontCenterBack:true;targets:readonly CompleteTarget[];imageryURL:null;sourceLabel:string}>;
const markerRoles:Record<string,PointRole>={FrontMarker:'green-front',CenterMarker:'green-center',BackMarker:'green-back',TeeboxMarker:'tee',ApproachMarker:'approach'};
const traces=new Set(['HoleBoundry','GreenTrace','FairwayTrace','BunkerTrace','WaterTrace','TeeboxTrace','CartpathTrace','WaterPath']);
const rows=(x:unknown,n:number):unknown[]=>{if(!Array.isArray(x)||x.length>n)throw Error('COMPLETE_ARRAY_BOUND');return x;};
const sourceId=(x:unknown):x is SourceId=>typeof x==='string'&&!!x.trim()&&x.length<=150||typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
const numeric=(x:unknown,max=100000)=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=max?x:null;
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
const label=(x:unknown,fallback:string)=>typeof x==='string'&&!!x.trim()&&x.length<=200?x:fallback;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function point(x:unknown,p:CompleteCoursePolicyV1):MapPoint|null{
 if(!x||typeof x!=='object'||Array.isArray(x))return null;const v=x as Record<string,unknown>,lat=v.latitude,lon=v.longitude,b=p.coordinateReview.bounds;
 return typeof lat==='number'&&typeof lon==='number'&&Number.isFinite(lat)&&Number.isFinite(lon)&&!(lat===0&&lon===0)&&lat>=b.south&&lat<=b.north&&lon>=b.west&&lon<=b.east?{latitude:lat,longitude:lon}:null;
}
function authorityCurrent(a:CompleteAuthority,time:number){
 const p=a.policy,e=a.envelope;
 return p.schemaVersion==='soulgolf.complete-course-policy.v1'&&p.publicId==='2XS4FGGP'&&p.endpoint==='/courses/getCourseGroupDetail'&&p.sourceClass==='STRACKA_INTERNAL'&&p.capabilities.scorecardDisplay===true&&p.capabilities.referenceCoordinateDisplay===true&&p.capabilities.liveDistances===true&&p.capabilities.frontCenterBackYardages===true&&p.capabilities.targetMarkers===true&&p.capabilities.extraImageRequests===false&&p.review.membershipRule==='declared-course-tee-18-by-hole-id-v1'&&p.review.referenceCoordinatesAreNotTargets===true&&p.coordinateReview.crs==='provider-geographic-decimal-degrees'&&p.coordinateReview.providerEvidenceRef==='RYAN-WRITTEN-COORDINATES-20261118'&&e.schemaVersion==='soulgolf.complete-course-delivery.v1'&&e.publicId===p.publicId&&e.endpoint===p.endpoint&&e.coursePolicySHA256===a.policySHA256&&same(e.binding,p.binding)&&e.associationSourceSHA256===p.review.associationSourceSHA256&&e.nativeIntegrationCommit===p.review.nativeIntegrationCommit&&e.fetchedAt>=p.approvedAt&&e.fetchedAt<=time&&e.displayUntil>time&&e.displayUntil<=Math.min(p.displayUntil,p.expiresAt,p.licenseUntil,p.hostUntil,p.enrollmentExpiresAt)&&!e.devicePersistence&&!e.serverPersistence;
}
export function createCompleteCourseSession(readNativeAuthority:()=>CompleteAuthority|null,now=Date.now){
 let raw:Record<string,unknown>|null=null,courses:CourseCard[]=[],rootHoles=new Map<number,Record<string,unknown>>(),chains=new Map<number,CompleteChain[]>(),markers=new Map<number,Map<PointRole,MapPoint|null>>(),authority:CompleteAuthority|null=null,view:CompleteHoleView|null=null,selectedCourse:SourceId|null=null,selectedTee:SourceId|null=null,holeNumber=1,issue:string|null=null,sealed=false,disposed=false,last=now(),timer:ReturnType<typeof setTimeout>|undefined;
 const listeners=new Set<()=>void>();let gpsRecords=0,quarantined=0;const notify=()=>{for(const f of listeners)f();};
 const clear=(reason:string)=>{if(timer)clearTimeout(timer);timer=undefined;raw=null;courses=[];rootHoles.clear();chains.clear();markers.clear();authority=null;view=null;selectedCourse=null;selectedTee=null;issue=reason;notify();};
 const current=()=>{const time=now();if(time<last){clear('CLOCK');return false;}last=time;let host:CompleteAuthority|null=null;try{host=readNativeAuthority();}catch{}if(disposed||!host||!authority||!authorityCurrent(host,time)||!same(host,authority)){if(raw)clear('EXPIRED_OR_HOST_CHANGED');return false;}return true;};
 const publish=()=>{
  if(!current()||!authority)return false;const c=courses.find(v=>v.id===selectedCourse),t=c?.tees.find(v=>v.id===selectedTee),candidates=c?.tees.flatMap(tee=>tee.holes.filter(h=>h.number===holeNumber))??[],ids=[...new Set(candidates.map(h=>h.id))];
  const h=t?.holes.find(v=>v.number===holeNumber),id=h?.id??(ids.length===1?ids[0]:null),root=id===null?null:rootHoles.get(id),par=h?.par??(candidates.length&&candidates.every(v=>v.par===candidates[0].par)?candidates[0].par:null);
  const tee=h?.tee??(root?point(root.teeGPSCoordinate,authority.policy):null),approach=h?.approach??(root?point(root.approachGPSCoordinate,authority.policy):null),green=h?.green??(root?point(root.greenGPSCoordinate,authority.policy):null);
  const referenceSource=(field:'tee'|'approach'|'green')=>{const key=field+'GPSCoordinate';if(h?.[field]&&c&&t)return `courses[${c.sourceIndex}].tees[${t.sourceIndex}].holes[${h.sourceIndex}].${key}`;if(root&&point(root[key],authority!.policy)&&Array.isArray(raw?.holes))return `holes[${raw.holes.indexOf(root)}].${key}`;return null;};
  view=Object.freeze({referenceSources:{tee:referenceSource('tee'),approach:referenceSource('approach'),green:referenceSource('green')},publicId:authority.policy.publicId,courseName:c?.name??label(raw?.name,authority.policy.identityReview.displayName),courseId:c?.id??null,teeId:t?.id??null,holeId:id,holeNumber,par:par||null,allocation:h?.allocation??null,cardDistance:h?.cardDistance??null,distanceUnit:'provider-unconfirmed',tee,approach,green,referenceProvenance:h?.tee&&h?.green?'selected-tee-scorecard':tee&&green?'root-scorecard':'unavailable',chains:id===null?[]:chains.get(id)??[],courseChoices:courses.map(v=>({id:v.id,name:v.name})),teeChoices:c?.tees.map(v=>({id:v.id,name:v.name,rating:v.rating,slope:v.slope,cardDistance:v.cardDistance}))??[],selectedTee:t?{rating:t.rating,slope:t.slope,cardDistance:t.cardDistance}:null,holeNumbers:c?Array.from({length:18},(_,i)=>i+1):[],fetchedAt:authority.envelope.fetchedAt,displayUntil:authority.envelope.displayUntil,referenceDisplayReviewed:true,liveDistances:true,frontCenterBack:true,targets:[...(tee?[{role:'tee-reference' as const,point:tee}]:[]),...(approach?[{role:'approach-reference' as const,point:approach}]:[]),...(green?[{role:'green-reference' as const,point:green}]:[]),...(id===null?[]:[...(markers.get(id)?.entries()??[])].flatMap(([role,p])=>p?[{role,point:p}]:[]))],imageryURL:null,sourceLabel:'STRACKA course references · Google satellite'});notify();return true;
 };
 return{
  subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},read(){current();return view;},
  accept(bytes:Uint8Array){
   if(sealed||disposed||bytes.length>LIMITS.httpBytes)return false;let a:CompleteAuthority|null=null;try{a=readNativeAuthority();}catch{}if(!a||!authorityCurrent(a,now()))return false;sealed=true;authority=JSON.parse(JSON.stringify(a));
   try{
    raw=record(JSON.parse(utf8(bytes)));if(raw.publicId!==a.policy.publicId){clear('COMPLETE_COURSE_IDENTITY');return false;}
    // Root retained in RAM even if coverage validation below fails. No second paid request is needed to inspect bounded metadata.
    let gps:unknown[]=[];try{if(raw.data!==undefined&&raw.data!==null&&raw.data!==''||Array.isArray(raw.gpsItems))gps=decodeGPSBytes(bytes).items;}catch{issue='GEOMETRY_DECODE_UNAVAILABLE';}gpsRecords=gps.length;
    for(const v of rows(raw.holes,500)){if(!v||typeof v!=='object'||Array.isArray(v)){quarantined++;continue;}const r=v as Record<string,unknown>;if(!positive(r.holeId)){quarantined++;continue;}if(rootHoles.has(r.holeId))throw Error('COMPLETE_ROOT_HOLE_CONFLICT');rootHoles.set(r.holeId,r);}
    const courseIds=new Set<SourceId>();for(const [ci,v]of rows(raw.courses,64).entries()){
     const c=record(v);if(!sourceId(c.courseId)){quarantined++;continue;}if(courseIds.has(c.courseId))throw Error('COMPLETE_COURSE_ID_CONFLICT');courseIds.add(c.courseId);const tees:TeeCard[]=[],teeIds=new Set<SourceId>();
     for(const [ti,w]of rows(c.tees,100).entries()){try{
      const t=record(w);if(t.isTeeActive===false||t.courseId!==undefined&&t.courseId!==c.courseId){quarantined++;continue;}if(!sourceId(t.teeId)){quarantined++;continue;}if(teeIds.has(t.teeId))throw Error('COMPLETE_TEE_ID_CONFLICT');teeIds.add(t.teeId);const entries=rows(t.holes,72);if(entries.length!==18){quarantined++;continue;}const seenIds=new Set<number>(),seenNumbers=new Set<number>(),holes:CardHole[]=[];
      for(const [hi,x] of entries.entries()){const h=record(x);if(!positive(h.holeId)||!positive(h.holeNumber)||h.holeNumber>18||seenIds.has(h.holeId)||seenNumbers.has(h.holeNumber)||!rootHoles.has(h.holeId)||h.isHoleActive===false)throw Error('COMPLETE_HOLE_ASSOCIATION');const root=rootHoles.get(h.holeId)!;if(root.holeNumber!==undefined&&root.holeNumber!==h.holeNumber)throw Error('COMPLETE_ROOT_NUMBER_CONFLICT');seenIds.add(h.holeId);seenNumbers.add(h.holeNumber);holes.push({sourceIndex:hi,id:h.holeId,number:h.holeNumber,par:positive(h.par)&&h.par<=10?h.par:null,allocation:positive(h.allocation)&&h.allocation<=18?h.allocation:null,cardDistance:typeof h.yardage==='number'&&Number.isFinite(h.yardage)&&h.yardage>0?h.yardage:null,tee:point(h.teeGPSCoordinate,a.policy),approach:point(h.approachGPSCoordinate,a.policy),green:point(h.greenGPSCoordinate,a.policy)});}
      tees.push({id:t.teeId,name:label(t.teeName,'Unnamed tee'),rating:numeric(t.rating,200),slope:numeric(t.slope,500),cardDistance:numeric(t.yardage),sourceIndex:ti,holes});
     }catch{quarantined++;}}if(tees.length)courses.push({id:c.courseId,name:label(c.name,a.policy.identityReview.displayName),sourceIndex:ci,tees});else quarantined++;
    }
    const associations=new Map<number,number>();for(const c of courses)for(const tee of c.tees)for(const h of tee.holes){if(associations.has(h.id)&&associations.get(h.id)!==h.number)throw Error('COMPLETE_SHARED_NUMBER_CONFLICT');associations.set(h.id,h.number);}
    const members=new Set(courses.flatMap(c=>c.tees.flatMap(t=>t.holes.map(h=>h.id))));let count=0;
    for(const [i,v]of gps.entries()){try{
     const g=record(v);const role=typeof g.gpsType==='string'&&Object.hasOwn(markerRoles,g.gpsType)?markerRoles[g.gpsType]:undefined;if(positive(g.holeId)&&members.has(g.holeId)&&role){const list=markers.get(g.holeId)??new Map<PointRole,MapPoint|null>();list.set(role,list.has(role)?null:point(g.gpsCoordinate,a.policy));markers.set(g.holeId,list);continue;}if(!positive(g.holeId)||!members.has(g.holeId)||typeof g.gpsType!=='string'||!traces.has(g.gpsType)){quarantined++;continue;}if(g.shapes==null)continue;
     for(const [si,shape]of rows(g.shapes,LIMITS.groups).entries()){const p=rows(shape,LIMITS.groupPoints);count+=p.length;if(count>LIMITS.responsePoints)throw Error('COMPLETE_GEOMETRY_LIMIT');const points=p.map(v=>point(v,a.policy));if(points.length<2||points.some(v=>v===null)||!points.some(v=>v?.latitude!==points[0]?.latitude||v?.longitude!==points[0]?.longitude)){quarantined++;continue;}const list=chains.get(g.holeId)??[];list.push({key:i+':'+si,kind:g.gpsType,points:points as MapPoint[]});chains.set(g.holeId,list);}
    }catch{quarantined++;}}
    if(courses.length===1){selectedCourse=courses[0].id;if(courses[0].tees.length===1)selectedTee=courses[0].tees[0].id;}issue=courses.length?issue:'NO_COMPLETE_SCORECARD';
   }catch(error){issue=error instanceof Error&&/^COMPLETE_[A-Z_]{1,60}$/.test(error.message)?error.message:'COMPLETE_PARSE_ERROR';courses=[];rootHoles.clear();chains.clear();markers.clear();}
   timer=setTimeout(()=>clear('EXPIRED'),Math.max(0,a.envelope.displayUntil-now()));publish();return true;
  },
  selectHole(n:number){if(!current()||!Number.isSafeInteger(n)||n<1||n>18)return false;holeNumber=n;return publish();},
  selectCourse(id:SourceId){if(!current()||!courses.some(c=>c.id===id))return false;selectedCourse=id;selectedTee=null;holeNumber=1;const c=courses.find(v=>v.id===id)!;if(c.tees.length===1)selectedTee=c.tees[0].id;return publish();},
  selectTee(id:SourceId){if(!current()||!courses.find(c=>c.id===selectedCourse)?.tees.some(t=>t.id===id))return false;selectedTee=id;return publish();},
  diagnostic(){current();const members=new Set(courses.flatMap(c=>c.tees.flatMap(t=>t.holes.map(h=>h.id)))),sourceChains=[...members].flatMap(id=>chains.get(id)??[]),geometryCounts:Record<string,number>={};for(const chain of sourceChains)geometryCounts[chain.kind]=(geometryCounts[chain.kind]??0)+1;return{sourceRetained:!!raw,courseCards:courses.length,teeCards:courses.reduce((n,c)=>n+c.tees.length,0),associatedHoles:members.size,holesWithOutlines:[...members].filter(id=>(chains.get(id)?.length??0)>0).length,sourceChains:sourceChains.length,geometryCounts,markerPoints:[...markers.values()].reduce((n,roles)=>n+[...roles.values()].filter(Boolean).length,0),gpsRecords,quarantined,issue};},
  clear,dispose(){disposed=true;clear('DISPOSED');listeners.clear();},
 };
}
export type CompleteCourseSession=ReturnType<typeof createCompleteCourseSession>;

// Measurements use actual reviewed source roles; provider precision is unknown, never invented.
export function completeRanges(view:CompleteHoleView|null,fix:Fix|null,now=Date.now()){
 if(!view||view.displayUntil<=now||fixIssue(fix,now)||!fix)return [];
 return view.targets.flatMap(target=>{const meters=distanceMeters(fix,target.point);return meters<=2000?[{role:target.role,meters,yards:meters/0.9144}]:[];});
}
