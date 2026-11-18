import type {HoleOutlinesV1,NamedCoordinate,SourceChainV1,SourceGPSFeature} from './contract';
import {decodeGPSBytes,fail,LIMITS,record} from './decode';
export type HostReview=Readonly<{
 sourceClass:HoleOutlinesV1['sourceClass'];publicId:string;selection:HoleOutlinesV1['selection'];binding:HoleOutlinesV1['binding'];
 fetchedAt:number;displayUntil:number;licenseUntil:number;grantUntil:number;hostUntil:number;revision:number;
 foreground:boolean;revoked:boolean;developmentOwnerAllowed:boolean;attribution:string;coordinateReview:HoleOutlinesV1['coordinateReview'];
 evidence:{license:string;coordinates:string;selection:string;reviewer:string};
}>;
const types:readonly string[]=['HoleBoundry','GreenTrace','FairwayTrace','BunkerTrace','WaterTrace','TeeboxTrace','CartpathTrace','WaterPath'];
const positive=(n:unknown):n is number=>Number.isSafeInteger(n)&&(n as number)>0;
const label=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>0&&s.length<=256;
const id=(v:unknown)=>v===null||label(v)||positive(v);
export function reviewValid(h:HostReview,now:number):boolean{
 try{
  const c=h.coordinateReview,b=c.bounds,s=h.selection;
  return ['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(h.sourceClass)&&label(h.publicId)&&h.developmentOwnerAllowed===true&&h.foreground&&!h.revoked&&Number.isSafeInteger(h.revision)&&h.revision>=0&&
   [h.fetchedAt,h.displayUntil,h.licenseUntil,h.grantUntil,h.hostUntil,now].every(Number.isSafeInteger)&&h.fetchedAt<=now&&h.displayUntil>now&&h.displayUntil<=Math.min(h.licenseUntil,h.grantUntil,h.hostUntil)&&
   [h.binding.memberScope,h.binding.installationScope,h.binding.grantScope].every(label)&&[h.evidence.license,h.evidence.coordinates,h.evidence.selection,h.evidence.reviewer].every(label)&&label(h.attribution)&&
   Number.isSafeInteger(s.sourceLayoutIndex)&&s.sourceLayoutIndex>=0&&s.sourceLayoutIndex<64&&id(s.sourceLayoutId)&&positive(s.holeId)&&positive(s.holeNumber)&&s.holeNumber<=72&&
   c.fieldOrder==='named-latitude-longitude'&&['provider-geographic-unconfirmed','EPSG:4326'].includes(c.crs)&&c.evidenceRef===h.evidence.coordinates&&label(c.boundsEvidenceRef)&&
   [b.west,b.east,b.south,b.north].every(Number.isFinite)&&b.west>=-180&&b.east<=180&&b.west<b.east&&b.south>=-85&&b.north<=85&&b.south<b.north;
 }catch{return false;}
}
export function freezeDeep<T>(value:T):T{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const v of Object.values(value))freezeDeep(v);Object.freeze(value);}return value;}
export function normalizeOutlines(bytes:Uint8Array,host:HostReview,now:number):HoleOutlinesV1{
 if(!reviewValid(host,now))return fail('HOST_REVIEW_REQUIRED');
 return normalizeDecodedOutlines(decodeGPSBytes(bytes),host,now);
}
// Reuses a private decoded source; reads only, never mutates its arrays or point ordering.
export function normalizeDecodedOutlines(decoded:Readonly<ReturnType<typeof decodeGPSBytes>>,host:HostReview,now:number,reviewedCourseLayouts=false):HoleOutlinesV1{
 if(!reviewValid(host,now))return fail('HOST_REVIEW_REQUIRED');
 const {root,items,representation}=decoded,selection=host.selection;
 if(!Array.isArray(items)||items.length>LIMITS.items)return fail('DECODED_ITEM_LIMIT');
 if(root.publicId!==host.publicId)return fail('COURSE_IDENTITY_MISMATCH');
 if(!Array.isArray(root.layouts)||!root.layouts.length||root.layouts.length>64)return fail('LAYOUT_REQUIRED');
 const layout=record(root.layouts[selection.sourceLayoutIndex]);
 if((layout.layoutId??null)!==selection.sourceLayoutId)return fail('LAYOUT_ID_MISMATCH');
 if(!Array.isArray(layout.holes)||!layout.holes.length||layout.holes.length>72)return fail('HOLE_ROWS_REQUIRED');
 const selectedIds=new Map<number,number>(),selectedNumbers=new Set<number>();
 for(const raw of layout.holes){const h=record(raw);if(!positive(h.holeId)||!positive(h.holeNumber)||h.holeNumber>72)return fail('HOLE_IDENTITY_INVALID');if(selectedIds.has(h.holeId)||selectedNumbers.has(h.holeNumber))return fail('AMBIGUOUS_HOLE');selectedIds.set(h.holeId,h.holeNumber);selectedNumbers.add(h.holeNumber);}
 if(selectedIds.get(selection.holeId)!==selection.holeNumber)return fail('SELECTED_HOLE_MISMATCH');
 // Other valid rows may not contradict this hole identity. Invalid nonselected rows are not repaired.
 let rows=0;for(const raw of root.layouts){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)){if(reviewedCourseLayouts)continue;return fail('HOLE_ROWS_REQUIRED');}
  const other=record(raw);if(!Array.isArray(other.holes)){if(reviewedCourseLayouts)continue;return fail('HOLE_ROWS_REQUIRED');}if(other.holes.length>72)return fail('HOLE_ROWS_REQUIRED');
  for(const rawHole of other.holes){if(++rows>2000)return fail('HOLE_ROW_LIMIT');if(!rawHole||typeof rawHole!=='object'||Array.isArray(rawHole)){if(reviewedCourseLayouts)continue;return fail('INVALID_OBJECT');}const h=record(rawHole);if(h.holeId===selection.holeId&&h.holeNumber!==selection.holeNumber)return fail('CONFLICTING_HOLE_NUMBER');}
 }

 const outlines:SourceChainV1[]=[],quarantined:HoleOutlinesV1['quarantined'][number][]=[];let total=0,selected=0;
 const quarantine=(i:number,j:number|null,reason:string)=>quarantined.push({sourceItemIndex:i,sourceShapeIndex:j,reason});
 const bounds=host.coordinateReview.bounds;
 const point=(v:unknown):NamedCoordinate|null=>{try{const c=record(v),lat=c.latitude,lon=c.longitude;if(typeof lat!=='number'||typeof lon!=='number'||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180||(lat===0&&lon===0)||lat<bounds.south||lat>bounds.north||lon<bounds.west||lon>bounds.east)return null;return{latitude:lat,longitude:lon};}catch{return null;}};
 for(let i=0;i<items.length;i++){
  const item=record(items[i]);if(!positive(item.holeId))return fail('GPS_HOLE_IDENTITY_INVALID');
  if(item.shapes!==null&&item.shapes!==undefined&&!Array.isArray(item.shapes))return fail('SHAPE_GROUPS_REQUIRED');
  const groups=(item.shapes??[]) as unknown[];if(groups.length>LIMITS.groups)return fail('SHAPE_GROUP_LIMIT');
  for(const group of groups){if(!Array.isArray(group))return fail('SHAPE_POINTS_REQUIRED');if(group.length>LIMITS.groupPoints)return fail('GROUP_POINT_LIMIT');total+=group.length;if(total>LIMITS.responsePoints)return fail('RESPONSE_POINT_LIMIT');}
  if(!selectedIds.has(item.holeId)){quarantine(i,null,'OUTSIDE_SELECTED_LAYOUT');continue;}
  if(item.holeId!==selection.holeId)continue;
  if(typeof item.gpsType!=='string'||!types.includes(item.gpsType)){quarantine(i,null,'SOURCE_TYPE_UNREVIEWED');continue;}
  if(!groups.length){quarantine(i,null,'NO_SOURCE_CHAIN');continue;}
  for(let j=0;j<groups.length;j++){
   const group=groups[j] as unknown[];if(group.length<2){quarantine(i,j,'INSUFFICIENT_POINTS');continue;}
   const points=group.map(point);if(points.some(p=>p===null)){quarantine(i,j,'COORDINATE_REVIEW_FAILED');continue;}
   const chain=points as NamedCoordinate[];if(!chain.some(p=>p.latitude!==chain[0].latitude||p.longitude!==chain[0].longitude)){quarantine(i,j,'DEGENERATE_CHAIN');continue;}
   selected+=chain.length;if(selected>LIMITS.selectedPoints)return fail('SELECTED_POINT_LIMIT');
   const first=chain[0],last=chain[chain.length-1];
   outlines.push({sourceItemIndex:i,sourceShapeIndex:j,sourceHoleId:item.holeId,sourceType:item.gpsType as SourceGPSFeature,points:chain,closure:first.latitude===last.latitude&&first.longitude===last.longitude?'explicitly-closed':'open-as-supplied',topology:groups.length===1?'single-chain':'multiple-shapes-unresolved',semanticReview:['WaterPath','CartpathTrace'].includes(item.gpsType)?'provider-path-unreviewed':'trace-candidate',fill:'none',pointsModified:false});
  }
 }
 if(!outlines.length)return fail('NO_REVIEWED_SOURCE_CHAINS');
 return freezeDeep({schemaVersion:'soulgolf.hole-outlines.v1',sourceClass:host.sourceClass,publicId:host.publicId,selection:{...selection},source:{endpoint:'/courses/getCourseGroupGPS',fetchedAt:host.fetchedAt,displayUntil:host.displayUntil,representation,attribution:host.attribution},binding:{...host.binding},coordinateReview:{...host.coordinateReview,bounds:{...bounds}},outlines,quarantined,review:{state:'outline-development-reviewed',licenseEvidenceRef:host.evidence.license,coordinateEvidenceRef:host.evidence.coordinates,selectionEvidenceRef:host.evidence.selection,reviewerEvidenceRef:host.evidence.reviewer,strictFullCourseAccepted:false},capabilities:{polygonFill:false,greenTargets:false,frontCenterBackYardages:false,liveDistances:false,imagery:false,devicePersistence:false,serverPersistence:false,watchTransfer:false}} satisfies HoleOutlinesV1);
}
