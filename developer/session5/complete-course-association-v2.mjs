// OFFLINE association reference only. No transport, decoder, coordinates, persistence or live authority.
export const COMPLETE_ASSOCIATION_V3_RULE='reviewed-course-root-partial-scorecards-v3';
export const COMPLETE_ASSOCIATION_V2_RULE='root-holes-geometry-partial-tee-scorecards-v2';
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const sourceId=x=>positive(x)||(typeof x==='string'&&x.trim().length>0&&x.length<=150);
const eligibleActivity=x=>x===undefined||x===null||x===true;
const missing=x=>x===undefined||x===null||x===0;
const numberState=(x,max)=>missing(x)?'unavailable':positive(x)&&x<=max?'declared':'invalid';
function rows(x,max,code){if(!Array.isArray(x)||x.length>max)throw Error(code);return x;}
/** Call only on bounded parsed JSON and an already bounded decoded gpsItems array.
 * This establishes identities/numbering, NOT usable coordinates/geometry, data currency or authorization.
 */
export function associateCompleteCourseV2(root,items,expectedPublicId='2XS4FGGP'){
 if(typeof expectedPublicId!=='string'||!/^[-A-Za-z0-9_]{1,150}$/.test(expectedPublicId)||!record(root)||root.publicId!==expectedPublicId)throw Error('GROUP_IDENTITY');
 const holes=rows(root.holes,500,'ROOT_HOLE_ROWS'),gps=rows(items,2000,'GPS_ITEM_ROWS');
 const rejected=[],idCounts=new Map(),rootById=new Map();
 for(const h of holes)if(record(h)&&positive(h.holeId))idCounts.set(h.holeId,(idCounts.get(h.holeId)??0)+1);
 holes.forEach((h,sourceRootHoleIndex)=>{
  if(!record(h)||!positive(h.holeId)){rejected.push({source:'root',index:sourceRootHoleIndex,reason:'ROOT_ID_INVALID'});return;}
  if(idCounts.get(h.holeId)!==1){rejected.push({source:'root',index:sourceRootHoleIndex,reason:'ROOT_ID_DUPLICATE'});return;}
  const state=numberState(h.holeNumber,18);
  rootById.set(h.holeId,{sourceRootHoleIndex,holeId:h.holeId,holeNumber:state==='declared'?h.holeNumber:null,numberState:state,eligibleForAssociation:eligibleActivity(root.isActive)&&eligibleActivity(h.isHoleActive)});
 });
 const numberCounts=new Map();for(const h of rootById.values())if(h.eligibleForAssociation&&h.numberState==='declared')numberCounts.set(h.holeNumber,(numberCounts.get(h.holeNumber)??0)+1);
 const rootMembership=[...rootById.values()].map(h=>({...h,numberingUsable:h.eligibleForAssociation&&h.numberState==='declared'&&numberCounts.get(h.holeNumber)===1}));
 const rootLookup=new Map(rootMembership.map(h=>[h.holeId,h]));
 const canonicalHoles=rootMembership.filter(h=>h.numberingUsable).map(h=>({sourceRootHoleIndex:h.sourceRootHoleIndex,holeId:h.holeId,holeNumber:h.holeNumber})).sort((a,b)=>a.holeNumber-b.holeNumber);
 const all18Numbered=holes.length===18&&canonicalHoles.length===18&&Array.from({length:18},(_,i)=>i+1).every(n=>canonicalHoles.some(h=>h.holeNumber===n));
 const gpsAssociations=[];
 gps.forEach((g,sourceItemIndex)=>{
  const h=record(g)&&positive(g.holeId)?rootLookup.get(g.holeId):null;
  if(!h||!h.eligibleForAssociation){rejected.push({source:'gps',index:sourceItemIndex,reason:'GPS_ROOT_MEMBERSHIP'});return;}
  gpsAssociations.push({sourceItemIndex,sourceRootHoleIndex:h.sourceRootHoleIndex,holeId:h.holeId,canonicalHoleNumber:h.numberingUsable?h.holeNumber:null});
 });
 // Missing/partial/invalid scorecards NEVER erase independently valid root/GPS identities.
 let courses=[];try{courses=root.courses==null?[]:rows(root.courses,64,'COURSE_ROWS');}catch{rejected.push({source:'scorecards',index:-1,reason:'COURSE_ROWS'});}
 const courseCounts=new Map(),teeCards=[];let totalTeeRows=0,totalScoringRows=0;
 for(const c of courses)if(record(c)&&sourceId(c.courseId))courseCounts.set(c.courseId,(courseCounts.get(c.courseId)??0)+1);
 courses.forEach((c,sourceCourseIndex)=>{
  if(!record(c)||!sourceId(c.courseId)||courseCounts.get(c.courseId)!==1){rejected.push({source:'course',index:sourceCourseIndex,reason:'COURSE_ID_AMBIGUOUS'});return;}
  let tees=[];try{tees=c.tees==null?[]:rows(c.tees,100,'TEE_ROWS');}catch{rejected.push({source:'course',index:sourceCourseIndex,reason:'TEE_ROWS'});return;}const teeCounts=new Map();totalTeeRows+=tees.length;if(totalTeeRows>6400){rejected.push({source:'course',index:sourceCourseIndex,reason:'TOTAL_TEE_ROWS'});return;}
  for(const t of tees)if(record(t)&&sourceId(t.teeId))teeCounts.set(t.teeId,(teeCounts.get(t.teeId)??0)+1);
  tees.forEach((t,sourceTeeIndex)=>{
   const reject=reason=>rejected.push({source:'tee',sourceCourseIndex,index:sourceTeeIndex,reason});
   if(!record(t)||!sourceId(t.teeId)||teeCounts.get(t.teeId)!==1){reject('TEE_ID_AMBIGUOUS');return;}
   if(!eligibleActivity(t.isTeeActive)){reject(t.isTeeActive===false?'TEE_INACTIVE':'TEE_ACTIVITY_TYPE');return;}
   if(!missing(t.courseId)&&t.courseId!==c.courseId){reject('TEE_PARENT_CONFLICT');return;}
   let card=[];try{card=t.holes==null?[]:rows(t.holes,72,'TEE_HOLE_ROWS');}catch{reject('TEE_HOLE_ROWS');return;}totalScoringRows+=card.length;if(totalScoringRows>20000){reject('TOTAL_SCORING_ROWS');return;}
   const duplicateCounts=new Map();for(const h of card)if(record(h)&&positive(h.holeId))duplicateCounts.set(h.holeId,(duplicateCounts.get(h.holeId)??0)+1);
   const rowRefs=[];
   card.forEach((h,sourceTeeHoleIndex)=>{
    const r=record(h)&&positive(h.holeId)?rootLookup.get(h.holeId):null;
    if(!r||!r.eligibleForAssociation||duplicateCounts.get(h.holeId)!==1||!eligibleActivity(h.isHoleActive)){rejected.push({source:'scorecard',sourceCourseIndex,sourceTeeIndex,index:sourceTeeHoleIndex,reason:'SCORECARD_ROOT_MEMBERSHIP_OR_ACTIVITY'});return;}
    const n=numberState(h.holeNumber,72),alt=numberState(h.altHoleNumber,72);
    if(n==='invalid'||alt==='invalid'){rejected.push({source:'scorecard',sourceCourseIndex,sourceTeeIndex,index:sourceTeeHoleIndex,reason:'SCORECARD_NUMBER_TYPE'});return;}
    rowRefs.push({sourceTeeHoleIndex,holeId:h.holeId,sourceRootHoleIndex:r.sourceRootHoleIndex,canonicalHoleNumber:r.numberingUsable?r.holeNumber:null,sourceHoleNumber:n==='declared'?h.holeNumber:null,sourceAltHoleNumber:alt==='declared'?h.altHoleNumber:null,numberingRelation:n!=='declared'?'scorecard-unavailable':!r.numberingUsable?'root-unavailable':h.holeNumber===r.holeNumber?'same-source-number':'different-source-number'});
   });
   const covered=canonicalHoles.filter(h=>rowRefs.some(r=>r.holeId===h.holeId)).map(h=>h.holeNumber);
   teeCards.push({sourceCourseIndex,courseId:c.courseId,sourceTeeIndex,teeId:t.teeId,declaredRows:card.length,rowRefs,canonicalHoleNumbers:covered,coversAll18RootIdentities:all18Numbered&&card.length===18&&rowRefs.length===18&&covered.length===18});
  });
 });
 return {schemaVersion:'soulgolf.complete-course-association-candidate.v2',membershipRule:expectedPublicId==='2XS4FGGP'?COMPLETE_ASSOCIATION_V2_RULE:COMPLETE_ASSOCIATION_V3_RULE,use:'offline-review-only',publicId:root.publicId,runtimeActivated:false,nativeAuthorization:null,rootMembership,canonicalHoles,all18Numbered,gpsAssociations,teeCards,rejected,coordinateAndGeometryValidation:'not-performed',capabilities:{liveSource:false,geometryDisplay:false,scorecardDisplay:false,targetDistances:false,frontCenterBackYardages:false,polygonFill:false,imagery:false,devicePersistence:false,serverPersistence:false,watchTransfer:false}};
}
/** Reusable association for an already authenticated course. No default identity for v3. */
export function associateCompleteCourseV3(root,items,expectedPublicId){
 if(expectedPublicId===undefined)throw Error('EXPECTED_GROUP_IDENTITY_REQUIRED');
 return {...associateCompleteCourseV2(root,items,expectedPublicId),schemaVersion:'soulgolf.complete-course-association-candidate.v3',membershipRule:COMPLETE_ASSOCIATION_V3_RULE};
}
