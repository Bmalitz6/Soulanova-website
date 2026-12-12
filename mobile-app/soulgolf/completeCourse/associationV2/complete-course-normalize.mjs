// Pure bounded RAM projection. Caller must enforce its verified native authority and original expiry.
// No network, decompression, persistence, authentication or acquisition allowance is provided here.
import {associateCompleteCourseV3} from './complete-course-association-v2.mjs';

export const COMPLETE_NORMALIZATION_LIMITS=Object.freeze({groups:32,groupPoints:256,responsePoints:50000});
export const COMPLETE_NORMALIZATION_VERSION='soulgolf.complete-course-normalized.v1';
export const COMPLETE_GEOMETRY_TYPES=Object.freeze(['HoleBoundry','TeeboxTrace','GreenTrace','FairwayTrace','BunkerTrace','WaterTrace','GenericTrace','ContourTrace','CartpathTrace','VegetationTrace','TreesTrace','WaterPath','CartpathPath','DistancePath','ElevationPath','HazardPath','WidthPath']);
export const COMPLETE_MARKER_ROLES=Object.freeze({FrontMarker:'green-front',CenterMarker:'green-center',BackMarker:'green-back',TeeboxMarker:'tee',ApproachMarker:'approach',SprinklerMarker:'sprinkler',DistanceMarker:'distance-marker',SLAnchorMarker:'anchor'});
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const positive=(x,max)=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=max;
const integer=(x,max)=>Number.isSafeInteger(x)&&positive(x,max);
const label=x=>typeof x==='string'&&x.trim()&&x.length<=200?x:null;
const fact=(value,sourcePath)=>({value,sourcePath,providedBy:'STRACKA'});
function reviewedUnit(review){
 if(review==null||review.unit==='provider-unconfirmed')return {unit:'provider-unconfirmed',evidenceRef:null};
 if(!['yards','meters'].includes(review.unit)||typeof review.evidenceRef!=='string'||!/^[-A-Za-z0-9_]{1,150}$/.test(review.evidenceRef))throw Error('SCORECARD_UNIT_EVIDENCE_REQUIRED');
 return {unit:review.unit,evidenceRef:review.evidenceRef};
}
function validBounds(b){return record(b)&&['west','east','south','north'].every(k=>typeof b[k]==='number'&&Number.isFinite(b[k]))&&b.west>=-180&&b.east<=180&&b.south>=-90&&b.north<=90&&b.west<b.east&&b.south<b.north;}
export function completeCoordinate(x,bounds){
 if(!record(x))return null;const {latitude,longitude}=x;
 return typeof latitude==='number'&&typeof longitude==='number'&&Number.isFinite(latitude)&&Number.isFinite(longitude)&&!(latitude===0&&longitude===0)&&latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180&&latitude>=bounds.south&&latitude<=bounds.north&&longitude>=bounds.west&&longitude<=bounds.east?{latitude,longitude}:null;
}
function facts(row,path,unit){
 return {par:integer(row.par,10)?fact(row.par,path+'.par'):null,handicapAllocation:integer(row.allocation,18)?fact(row.allocation,path+'.allocation'):null,publishedDistance:positive(row.yardage,100000)?{...fact(row.yardage,path+'.yardage'),...unit}:null};
}
function references(row,path,bounds){
 return Object.fromEntries(['tee','approach','green'].map(role=>{const field=role+'GPSCoordinate',point=completeCoordinate(row[field],bounds);return [role,point?{point,role:role+'-reference',sourcePath:path+'.'+field,providedBy:'STRACKA',kind:'provider-reference'}:null];}));
}
/** expectedPublicId/bounds/unit evidence come from independently verified policy, never root metadata. */
export function normalizeCompleteCourse(root,gpsItems,{expectedPublicId,bounds,scorecardUnit}={}){
 if(!validBounds(bounds))throw Error('REVIEWED_COORDINATE_BOUNDS_REQUIRED');
 const geometryUnavailable=!Array.isArray(gpsItems)||gpsItems.length>2000;
 gpsItems=geometryUnavailable?[]:gpsItems;
 const unit=reviewedUnit(scorecardUnit),association=associateCompleteCourseV3(root,gpsItems,expectedPublicId);
 const issues=association.rejected.map(r=>({code:r.reason,source:r.source,index:r.index}));
 if(geometryUnavailable)issues.push({code:'GPS_ITEMS_UNAVAILABLE',source:'gps',index:-1});
 const eligibleRoots=association.rootMembership.filter(h=>h.eligibleForAssociation);
 const holes=association.canonicalHoles.map(h=>{const path=`holes[${h.sourceRootHoleIndex}]`,row=root.holes[h.sourceRootHoleIndex];return {...h,sourcePath:path,facts:facts(row,path,unit),references:references(row,path,bounds),geometry:[],markers:[]};});
 const lookup=new Map(holes.map(h=>[h.holeId,h]));
 const teeCards=association.teeCards.map(card=>{
  const c=root.courses[card.sourceCourseIndex],t=c.tees[card.sourceTeeIndex],path=`courses[${card.sourceCourseIndex}].tees[${card.sourceTeeIndex}]`;
  return {...card,courseName:label(c.name),teeName:label(t.teeName),courseHoleType:label(c.courseHoleType),courseTeeType:label(t.courseTeeType),teeType:label(t.teeType),teeColorType:label(t.teeColorType),sourcePath:path,
   rating:positive(t.rating,200)?fact(t.rating,path+'.rating'):null,slope:integer(t.slope,500)?fact(t.slope,path+'.slope'):null,
   par:integer(t.par,720)?fact(t.par,path+'.par'):null,publishedDistance:positive(t.yardage,100000)?{...fact(t.yardage,path+'.yardage'),...unit}:null,
   holes:card.rowRefs.map(ref=>{const row=t.holes[ref.sourceTeeHoleIndex],p=path+`.holes[${ref.sourceTeeHoleIndex}]`;return {...ref,sourcePath:p,facts:facts(row,p,unit),references:references(row,p,bounds)};})};
 });
 let pointCount=0;const markersByHole=new Map(),geometryHoleIds=new Set(),featureHoleIds=new Map(),featureChainCounts={},markerCounts={};
 for(const ref of association.gpsAssociations){
  const g=gpsItems[ref.sourceItemIndex],hole=lookup.get(ref.holeId),path=`decodedGPSItems[${ref.sourceItemIndex}]`;
  if(!hole)continue; // Valid but unnumbered identities never acquire a fabricated hole number.
  const role=typeof g.gpsType==='string'&&Object.hasOwn(COMPLETE_MARKER_ROLES,g.gpsType)?COMPLETE_MARKER_ROLES[g.gpsType]:null;
  if(role){
   const map=markersByHole.get(hole.holeId)??new Map();markersByHole.set(hole.holeId,map);
   if(map.has(role)){map.set(role,null);issues.push({code:'AMBIGUOUS_MARKER_ROLE',source:'gps',index:ref.sourceItemIndex});continue;}
   const point=completeCoordinate(g.gpsCoordinate,bounds);
   map.set(role,point?{role,point,kind:'provider-marker',providedBy:'STRACKA',sourceType:g.gpsType,sourcePath:path+'.gpsCoordinate',hazardMeaning:null}:null);
   if(!point)issues.push({code:'GPS_MARKER_COORDINATE_INVALID',source:'gps',index:ref.sourceItemIndex});
   continue;
  }
  if(!COMPLETE_GEOMETRY_TYPES.includes(g.gpsType)){issues.push({code:'GPS_TYPE_UNSUPPORTED',source:'gps',index:ref.sourceItemIndex});continue;}
  if(g.shapes==null){issues.push({code:'GPS_SHAPES_UNAVAILABLE',source:'gps',index:ref.sourceItemIndex});continue;}
  if(!Array.isArray(g.shapes)||g.shapes.length>COMPLETE_NORMALIZATION_LIMITS.groups){issues.push({code:'GPS_SHAPE_GROUP_LIMIT',source:'gps',index:ref.sourceItemIndex});continue;}
  for(const [shapeIndex,shape]of g.shapes.entries()){
   if(!Array.isArray(shape)||shape.length<2||shape.length>COMPLETE_NORMALIZATION_LIMITS.groupPoints){issues.push({code:'GPS_SHAPE_POINTS_INVALID',source:'gps',index:ref.sourceItemIndex});continue;}
   pointCount+=shape.length;
   if(pointCount>COMPLETE_NORMALIZATION_LIMITS.responsePoints){issues.push({code:'GPS_TOTAL_POINTS_LIMIT',source:'gps',index:ref.sourceItemIndex});break;}
   const points=shape.map(p=>completeCoordinate(p,bounds)),first=points[0],last=points.at(-1);
   if(points.some(p=>!p)||!points.some(p=>p.latitude!==first.latitude||p.longitude!==first.longitude)){issues.push({code:'GPS_SHAPE_COORDINATE_INVALID',source:'gps',index:ref.sourceItemIndex});continue;}
   const explicitlyClosed=first.latitude===last.latitude&&first.longitude===last.longitude;
   hole.geometry.push({key:ref.sourceItemIndex+':'+shapeIndex,sourceType:g.gpsType,sourcePath:path+`.shapes[${shapeIndex}]`,points,explicitlyClosed,fillAllowed:false,providedBy:'STRACKA'});
   geometryHoleIds.add(hole.holeId);featureChainCounts[g.gpsType]=(featureChainCounts[g.gpsType]??0)+1;
   const ids=featureHoleIds.get(g.gpsType)??new Set();ids.add(hole.holeId);featureHoleIds.set(g.gpsType,ids);
  }
 }
 for(const h of holes){h.markers=[...(markersByHole.get(h.holeId)?.values()??[])].filter(Boolean);for(const m of h.markers)markerCounts[m.sourceType]=(markerCounts[m.sourceType]??0)+1;}
 const referenceCounts=Object.fromEntries(['tee','approach','green'].map(r=>[r,holes.filter(h=>h.references[r]!==null).length]));
 return {schemaVersion:COMPLETE_NORMALIZATION_VERSION,publicId:expectedPublicId,name:label(root.name),association,holes,teeCards,
  providerFrontTeeId:integer(root.myFrontTeeId,2147483647)?root.myFrontTeeId:null,providerBackTeeId:integer(root.myBackTeeId,2147483647)?root.myBackTeeId:null,
  scorecardUnit:unit,hazardTargets:[],hazardTargetStatus:'provider-semantics-unconfirmed',issues,
  coverage:{rootIdentities:eligibleRoots.length,numberedHoles:holes.length,sourceGPSRecords:gpsItems.length,associatedGPSRecords:association.gpsAssociations.length,holesWithGeometry:geometryHoleIds.size,featureChainCounts,featureHoleCounts:Object.fromEntries([...featureHoleIds].map(([k,v])=>[k,v.size])),markerCounts,referenceCounts}};
}

/** A missing tee row affects only tee facts; it never removes root numbering/geometry/references. */
export function selectNormalizedCompleteHole(course,holeNumber,selection={}){
 const h=course.holes.find(h=>h.holeNumber===holeNumber);if(!h)return null;
 const card=course.teeCards.find(t=>t.courseId===selection.courseId&&t.teeId===selection.teeId)??null,row=card?.holes.find(r=>r.holeId===h.holeId)??null;
 return {...h,publicId:course.publicId,selectedTee:card,selectedTeeRow:row,
  facts:{par:row?.facts.par??h.facts.par,handicapAllocation:row?.facts.handicapAllocation??h.facts.handicapAllocation,publishedDistance:row?.facts.publishedDistance??h.facts.publishedDistance},
  references:Object.fromEntries(['tee','approach','green'].map(role=>[role,row?.references[role]??h.references[role]]))};
}

/** Provider supplies the point; Soulanova calculates the distance. Never a provider yardage claim. */
export function calculateCompleteTargetDistance(origin,target,{originKind,now}={}){
 if(!['device-gps','tee-preview'].includes(originKind)||!target||!['provider-marker','provider-reference'].includes(target.kind))return null;
 const world={west:-180,east:180,south:-90,north:90},a=completeCoordinate(origin,world),b=completeCoordinate(target.point,world);if(!a||!b)return null;
 if(originKind==='device-gps'&&(!Number.isFinite(now)||!Number.isFinite(origin.timestamp)||now-origin.timestamp>15000||origin.timestamp-now>2000||!(typeof origin.horizontalAccuracy==='number'&&Number.isFinite(origin.horizontalAccuracy)&&origin.horizontalAccuracy>=0&&origin.horizontalAccuracy<=20)||!(origin.mocked===undefined||origin.mocked===false)))return null;
 const rad=Math.PI/180,dlat=(b.latitude-a.latitude)*rad,dlon=(b.longitude-a.longitude)*rad;
 const q=Math.sin(dlat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dlon/2)**2,meters=6371008.8*2*Math.atan2(Math.sqrt(Math.min(1,q)),Math.sqrt(Math.max(0,1-q)));
 if(!Number.isFinite(meters)||meters>2000)return null;
 return {meters,yards:meters/0.9144,calculatedBy:'Soulanova',method:'haversine-mean-earth-radius-6371008.8m',originKind,targetProvidedBy:'STRACKA',targetRole:target.role,targetSourcePath:target.sourcePath};
}
