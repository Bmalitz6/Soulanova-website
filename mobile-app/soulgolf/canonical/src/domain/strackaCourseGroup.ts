// Owner-supplied public response paths. Values are processed only in an authorized local workflow.
import type {Coordinate} from './types.ts';
import type {Provenance} from './courseLibrary.ts';
import {normalizeStagedCourse} from './courseLibrary.ts';
import {parseDocumentedHoleData} from './strackaDocumented.ts';
import type {DocumentedScoringHole} from './strackaDocumented.ts';
import {reviewGPSTypeName} from './strackaGPSType.ts';
import {validCoordinate} from './golf.ts';
import {parseGPSCoordinateShapes,prepareReviewedShapeFeatures} from './strackaShapes.ts';
import type {ShapeApproval,ShapeCoordinates} from './strackaShapes.ts';
export type SourceId=string|number;
export type GroupReview={topLevelHoleIdField:string;topLevelHoleNumberField?:string;topLevelMembershipReviewed:true};
export type GroupGPS={sourceIndex:number;holeId:number;gpsTypeName?:string;referenceCoordinate?:Coordinate;shapes:ShapeCoordinates};
export type GroupTee={teeId:SourceId;teeName:string;teeColorType?:string|number;holes:DocumentedScoringHole[]};
export type GroupCourse={courseId:SourceId;name:string;courseHoleType?:string|number;tees:GroupTee[]};
export type DocumentedCourseGroup={publicId:string;courseGroupId:SourceId;name:string;slug?:string;facilityReference?:Coordinate;courses:GroupCourse[];gpsItems:GroupGPS[];topLevelHoleIds:number[];unreferencedTopLevelHoleIds:number[];exampleStringEvidenceOnly:true};
function obj(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Object required');return v as Record<string,unknown>;}
function text(v:unknown){if(typeof v!=='string'||!v.trim())throw Error('Source label required');return v;}
function id(v:unknown):SourceId{if(typeof v==='string'&&v.trim()&&v.length<=150||typeof v==='number'&&Number.isSafeInteger(v))return v as SourceId;throw Error('Source identity must be a nonempty string or integer; no coercion');}
function int(v:unknown){if(!Number.isSafeInteger(v))throw Error('Integer holeId required');return v as number;}
function list(v:unknown,max=5000){if(!Array.isArray(v)||v.length>max)throw Error('Bounded source array required');return v;}
function enumScalar(v:unknown){if(v===null||v===undefined)return undefined;if(typeof v==='string'||typeof v==='number'&&Number.isSafeInteger(v))return v;throw Error('Unsupported enum scalar');}
function coordinate(v:unknown){if(v===null||v===undefined)return undefined;if(Array.isArray(v)||!validCoordinate(v))throw Error('Invalid named source reference coordinate');return{latitude:v.latitude,longitude:v.longitude};}
function field(v:string){if(typeof v!=='string'||!v||['__proto__','prototype','constructor'].includes(v)||v.includes('/'))throw Error('Explicit reviewed top-level hole field required');return v;}
export function courseGroupSelectionId(publicId:string,courseId:SourceId,teeId:SourceId){return`${publicId}:course:${encodeURIComponent(typeof courseId+':'+courseId)}:tee:${encodeURIComponent(typeof teeId+':'+teeId)}`;}
export function parseCourseGroupDetail(input:unknown,review:GroupReview):DocumentedCourseGroup{
 if(review?.topLevelMembershipReviewed!==true)throw Error('Top-level membership review required');const key=field(review.topLevelHoleIdField),numberKey=review.topLevelHoleNumberField===undefined?undefined:field(review.topLevelHoleNumberField);
 const root=obj(input),publicId=text(root.publicId),name=text(root.name),courseGroupId=id(root.courseGroupId);
 const top=new Map<number,number|undefined>();for(const raw of list(root.holes)){const h=obj(raw),holeId=int(h[key]);if(top.has(holeId))throw Error('Duplicate top-level hole identity');const n=numberKey===undefined?undefined:int(h[numberKey]);if(n!==undefined&&(n<1||n>18))throw Error('Unsupported top-level hole number');top.set(holeId,n);}
 const courseIds=new Set<SourceId>(),owner=new Map<number,SourceId>(),numbers=new Map<number,number>(),used=new Set<number>();
 const courses=list(root.courses,100).map(raw=>{const c=obj(raw),courseId=id(c.courseId);if(courseIds.has(courseId))throw Error('Duplicate courseId');courseIds.add(courseId);const teeIds=new Set<SourceId>();
  const tees=list(c.tees,100).map(raw=>{const t=obj(raw),teeId=id(t.teeId);if(teeIds.has(teeId))throw Error('Duplicate teeId within course');teeIds.add(teeId);
   const rows=list(t.holes,18),holes=rows.length?parseDocumentedHoleData(courseGroupSelectionId(publicId,courseId,teeId),rows,[]).holes:[];
   for(const h of holes){if(!top.has(h.holeId))throw Error('Scoring hole missing from top-level collection');if(top.get(h.holeId)!==undefined&&top.get(h.holeId)!==h.holeNumber)throw Error('Top-level/scoring numbering conflict');if(owner.has(h.holeId)&&owner.get(h.holeId)!==courseId)throw Error('Cross-course holeId is ambiguous without an explicit shared-hole contract');if(numbers.has(h.holeId)&&numbers.get(h.holeId)!==h.holeNumber)throw Error('Conflicting display number for shared holeId');owner.set(h.holeId,courseId);numbers.set(h.holeId,h.holeNumber);used.add(h.holeId);}
   return{teeId,teeName:text(t.teeName),teeColorType:enumScalar(t.teeColorType),holes};
  });return{courseId,name:text(c.name),courseHoleType:enumScalar(c.courseHoleType),tees};
 });
 let shapePoints=0;const gpsItems=list(root.gpsItems).map((raw,sourceIndex)=>{const g=obj(raw),holeId=int(g.holeId);if(!top.has(holeId)||!used.has(holeId))throw Error('GPS hole lacks verified top-level/course/tee membership');let gpsTypeName:string|undefined;
  if(g.gpsType!==null&&g.gpsType!==undefined){const label=reviewGPSTypeName(g.gpsType);if(label.status!=='recognized-name')throw Error('Unsupported numeric/unknown GPSType; no wire coercion');gpsTypeName=label.name;}
  const shapes=parseGPSCoordinateShapes(g.shapes);shapePoints+=shapes.pointCount;if(shapePoints>100000)throw Error('Course-group shape limit exceeded');
  return{sourceIndex,holeId,gpsTypeName,referenceCoordinate:coordinate(g.gpsCoordinate),shapes};
 });
 // Each tee retains its own scoped point observations; GPS array indices remain original.
 for(const course of courses)for(const tee of course.tees)for(const hole of tee.holes){
  hole.gpsItems=gpsItems.filter(g=>g.holeId===hole.holeId).map(g=>({rowIndex:g.sourceIndex,
   ...(g.referenceCoordinate?{point:{courseRecordId:courseGroupSelectionId(publicId,course.courseId,tee.teeId),holeId:g.holeId,origin:'gps' as const,rowIndex:g.sourceIndex,field:'gpsCoordinate',coordinate:g.referenceCoordinate}}:{}),
   ...(g.gpsTypeName?{typeNameReview:reviewGPSTypeName(g.gpsTypeName)}:{}),shapeCoordinateReview:g.shapes}));
 }
 const facility=root.facility===null||root.facility===undefined?undefined:obj(root.facility);
 return{publicId,courseGroupId,name,slug:root.slug===null||root.slug===undefined?undefined:text(root.slug),facilityReference:coordinate(facility?.gpsCoordinate),courses,gpsItems,topLevelHoleIds:[...top.keys()],unreferencedTopLevelHoleIds:[...top.keys()].filter(h=>!used.has(h)),exampleStringEvidenceOnly:true};
}
export type SelectionReview={courseId:SourceId;teeId:SourceId;selectedMembershipReviewed:true;yardageUnitsReviewed:true;geometryApprovals?:ShapeApproval[]};
export function normalizeCourseGroupSelection(group:DocumentedCourseGroup,review:SelectionReview,provenance:Provenance,now=Date.now(),demo=false){
 if(review.selectedMembershipReviewed!==true||review.yardageUnitsReviewed!==true||provenance.recordId!==group.publicId)throw Error('Exact selection, units and source-group review required');
 const course=group.courses.find(c=>c.courseId===review.courseId),tee=course?.tees.find(t=>t.teeId===review.teeId);if(!course||!tee||!tee.holes.length||tee.holes.some(h=>h.sourceFields.isHoleActive===false))throw Error('Selected course/tee missing, empty or inactive configuration unresolved');
 const approvals=review.geometryApprovals??[];if(!Array.isArray(approvals)||new Set(approvals.map(a=>a.gpsItemIndex)).size!==approvals.length)throw Error('Duplicate geometry approval');
 const selectedIds=new Set(tee.holes.map(h=>h.holeId));for(const a of approvals)if(a.fetchedAt!==provenance.fetchedAt||a.license!==provenance.license||!group.gpsItems.some(g=>g.sourceIndex===a.gpsItemIndex&&g.holeId===a.holeId&&selectedIds.has(g.holeId)))throw Error('Geometry approval outside selected membership/source');
 const id=courseGroupSelectionId(group.publicId,course.courseId,tee.teeId);
 const mapped=tee.holes.map(h=>{const features=[];for(const item of group.gpsItems.filter(g=>g.holeId===h.holeId)){const a=approvals.find(a=>a.gpsItemIndex===item.sourceIndex);if(!a)continue;const result=prepareReviewedShapeFeatures({courseRecordId:id,holeId:h.holeId,holeNumber:h.holeNumber,gpsItemIndex:item.sourceIndex,gpsType:item.gpsTypeName,shapes:item.shapes},a,now,provenance.expiresAt);if(result.status!=='ready')throw Error('Explicit geometry approval failed; no silent fallback');features.push(...result.features);}
  return{number:h.holeNumber,par:h.par,features:features.map(f=>({hole:h.holeNumber,kind:f.properties.kind,sourceId:f.properties.sourceId,geometry:f.geometry})),...(h.publishedYardage===undefined?{}:{teeDistances:{[tee.teeName]:h.publishedYardage}})};});
 const boundedProvenance={...provenance,expiresAt:Math.min(provenance.expiresAt,...approvals.map(a=>a.expiresAt))};
 const record=normalizeStagedCourse({schema:'soulgolf-course-staging-1',provenance:boundedProvenance,course:{name:course.name,city:'',state:'',demo,tees:[{name:tee.teeName}],holes:mapped}},now);
 // Scope round/course identity to selected course AND tee so tee-specific par cannot be collapsed.
 record.course.id=`${provenance.provider}:${id}`;
 record.course.providerSelection={groupPublicId:group.publicId,courseId:course.courseId,teeId:tee.teeId};
 return{...record,courseGroupReview:{publicId:group.publicId,courseGroupId:group.courseGroupId,groupName:group.name,selectedCourseId:course.courseId,selectedTeeId:tee.teeId,selectedTeeName:tee.teeName,selectedTeeColorType:tee.teeColorType,courseHoleType:course.courseHoleType,facilityReference:group.facilityReference,holes:tee.holes,gpsItems:group.gpsItems.filter(g=>selectedIds.has(g.holeId)),membershipSummary:{topLevelHoleIds:group.topLevelHoleIds,unreferencedTopLevelHoleIds:group.unreferencedTopLevelHoleIds,courseScorecards:group.courses.map(c=>({courseId:c.courseId,name:c.name,tees:c.tees.map(t=>({teeId:t.teeId,teeName:t.teeName,holes:t.holes.map(h=>({holeId:h.holeId,holeNumber:h.holeNumber,par:h.par,publishedYardage:h.publishedYardage}))}))}))},referenceCoordinatesAreNotTargets:true,exampleStringEvidenceOnly:true}};
}
