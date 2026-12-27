import {useEffect, useState} from 'react';
import {identityName} from '../canonical/src/data/courseIdentity';
import {ProviderError} from '../canonical/src/data/openGolf';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {MappedCourseDirectory} from '../fairwaymapper/directory';
import {fairwayMapperLayout} from '../fairwaymapper/layout';
import type {FieldRound, LocalRoundMaps} from '../fieldRound';
import {golfMemberBetaEnabled, productionGolfEnabled} from '../internalTestFlightPolicy';
import {memberOpenGolf} from '../memberOpenGolf';
import {
 golfbertNamedLayout, golfbertPreviewCourse, resolveGolfbertRecordWithMaps,
 readGolfbertCourseMatches, readGolfbertTeeCards, readMappedDirectoryGolfbertLayouts, retryableGolfbertMapError,
 pairMapForHole,type PairMap,
} from './golfbertPreview';
import {resolveGolfbertCourseRoutes} from './golfbertCourseRoutes';
import {openGolfCourseIdFromKey} from './openGolfHoleDiagrams';
import type {OwnerExportLayout} from './ownerExportLayout';
import {findReviewedHoleThumbnails, reviewedHoleThumbnailIdentity, type ReviewedHoleThumbnails} from './reviewedHoleThumbnails';
import {nationalCourseLayout,nationalRoundReference,validNationalRoundReference} from './nationalCoursePack';
import {restoreNationalCoursePack} from './useNationalCoursePack';

const directoryMapKey = /^course:osm:(?:node|way|relation):[1-9]\d*$/;

function storedRoutes(routes: LocalRoundMaps['routes']): PairMap[] {
 if (!Array.isArray(routes) || routes.length > 2) return [];
 const valid = routes.every(route => route && golfbertPreviewCourse('golfbert-preview-'+route.id) &&
  typeof route.label === 'string' && route.label.length > 0 && route.label.length <= 160 &&
  (route.teeOffset === 0 || route.teeOffset === 9) && (route.holeOrder === undefined ||
   Array.isArray(route.holeOrder) && route.holeOrder.length === 9 && new Set(route.holeOrder).size === 9 &&
   route.holeOrder.every((hole:number) => Number.isInteger(hole) && hole >= 1 && hole <= 18)));
 return valid && new Set(routes.map(route=>route.teeOffset)).size === routes.length
  ? routes.map(({id,label,teeOffset,holeOrder}) => ({id,label,teeOffset,holeOrder})) : [];
}

/** Keep the selected map identity with the encrypted scorecard. Acquire geometry again on resume. */
export function saveRoundMapReferences(courseId: string | number, alternateId?: string,
 routes?: readonly PairMap[], reviewed?: ReviewedHoleThumbnails, layout?:OwnerExportLayout): LocalRoundMaps | undefined {
 const golfbertCourseId = alternateId && alternateId !== courseId && golfbertPreviewCourse(alternateId) ? alternateId : undefined;
 const selectedRoutes = storedRoutes(routes);
 const reviewedScorecard = reviewedHoleThumbnailIdentity(reviewed);
 const nationalCourse=nationalRoundReference(layout,courseId);
 if (!golfbertCourseId && !selectedRoutes.length && !reviewedScorecard&&!nationalCourse) return;
 return {golfbertCourseId, routes:selectedRoutes.length ? selectedRoutes : undefined, reviewedScorecard,...(nationalCourse?{nationalCourse}:{})};
}

type MapSelection = {courseId?:string; routes?:readonly PairMap[]; layout?:OwnerExportLayout; publicCourseId?:string; retryable?:boolean};

async function restoreDirectoryMaps(key: string, name: string, signal: AbortSignal): Promise<MapSelection> {
 const publicCourseId = openGolfCourseIdFromKey(key);
 try {
  const record = publicCourseId ? await memberOpenGolf.detail(publicCourseId,signal)
   : (await new MappedCourseDirectory(memberOpenGolf).search({name},signal)).courses.find(row => 'course:'+row.id === key);
  if (!record || record.demo || identityName(record.name) !== identityName(name) ||
      (publicCourseId ? record.id !== publicCourseId : 'course:'+record.id !== key) || signal.aborted) return {};
  const course: DiscoveryCourse = {
   key,name:record.name,city:record.city,state:record.state,zip:record.postalCode,
   countryCode:record.countryCode,course:record,source:'course-api',
  };
  const selection:MapSelection = {publicCourseId, layout:fairwayMapperLayout(course)??undefined};
  try {
   if (!course.state || !(course.city || course.zip)) {
    const matches = await readMappedDirectoryGolfbertLayouts(course,signal);
    if (matches.length === 1) selection.courseId = 'golfbert-preview-'+matches[0].id;
    return selection;
   }
   const {matches,namedLayouts,pair,components} = await readGolfbertCourseMatches(course,signal);
   if (pair && components.length === pair.names.length) {
    selection.routes = components.map(({id,label}) => ({
     id,label,teeOffset:pair.names.findIndex(nine=>identityName(nine)===identityName(golfbertNamedLayout(label)?.name??''))*9,
    }));
   } else if (!namedLayouts && matches.length === 1) {
    selection.courseId = 'golfbert-preview-'+matches[0].id;
   } else if (!namedLayouts && matches.length > 1) {
    const rows = await Promise.all(matches.map(async match => ({
     course:match,cards:await readGolfbertTeeCards(match.id,signal),
    })));
    const distinct = await resolveGolfbertRecordWithMaps(rows,signal);
    if (distinct.length === 1) selection.courseId = 'golfbert-preview-'+distinct[0].course.id;
   }
   if(!selection.courseId&&publicCourseId&&(selection.routes?.length??0)<(record.holeCount===9?1:2)){
    const evidence=await memberOpenGolf.playableScorecard(record,signal);
    if(evidence&&!signal.aborted){
     const verified=await resolveGolfbertCourseRoutes(course,evidence,signal);
     if(verified.length)selection.routes=[...(selection.routes??[]),...verified.filter(route=>
      !selection.routes?.some(active=>active.teeOffset===route.teeOffset))];
    }
   }
  } catch (error) {
   selection.retryable = retryableGolfbertMapError(error);
  }
  return selection;
 } catch (error) {
  return {retryable:!(error instanceof ProviderError) || ![401,403,404].includes(error.status)};
 }
}

export function useSavedRoundMaps(round: FieldRound | null, selectedCourse: boolean, attempt: number, sessionCurrent: () => boolean) {
 const localRound = round && !round.publicId && !round.deletion ? round : null;
 const saved = localRound?.localMaps;
 const reviewed = findReviewedHoleThumbnails(saved?.reviewedScorecard);
 const routes = storedRoutes(saved?.routes);
 const key = String(localRound?.courseId??'');
 const embeddedId = key.startsWith('course:') ? key.slice(7) : undefined;
 const alternate = golfbertPreviewCourse(saved?.golfbertCourseId??'') ? saved?.golfbertCourseId
  : embeddedId && golfbertPreviewCourse(embeddedId) ? embeddedId : undefined;
 const name = localRound?.courseName;
 const national=saved?.nationalCourse;
 const nationalRequest=localRound&&!selectedCourse&&validNationalRoundReference(national,localRound.courseId)
   ?JSON.stringify([localRound.id,national.publicCourseId,national.revision]):undefined;
 const [nationalResult,setNationalResult]=useState<{request:string;layout?:OwnerExportLayout}>();
 useEffect(()=>{
  if(!nationalRequest||!national||!sessionCurrent())return;
  const controller=new AbortController();
  void restoreNationalCoursePack(national,controller.signal,localRound?.memberId).then(pack=>{
   if(controller.signal.aborted||!sessionCurrent())return;
   const compatible=pack&&(!national.geometryFallback||!!golfbertPreviewCourse(key)&&!!name&&
    identityName(pack.identity.name)===identityName(name)&&pack.identity.physicalHoles===(localRound?.holesToPlay??18));
   setNationalResult({request:nationalRequest,layout:compatible?{
    ...nationalCourseLayout(pack),geometryFallback:national.geometryFallback,
   }:undefined});
  }).catch(()=>{if(!controller.signal.aborted&&sessionCurrent())setNationalResult({request:nationalRequest});});
  return()=>controller.abort();
 },[nationalRequest,national,sessionCurrent,localRound?.memberId,localRound?.holesToPlay,key,name]);
 const nationalLayout=nationalRequest&&nationalResult?.request===nationalRequest?nationalResult.layout:undefined;
 const nationalPending=!!nationalRequest&&nationalResult?.request!==nationalRequest;
 const allHolesCovered=!!localRound&&Array.from({length:localRound.holesToPlay===9?9:18},(_,index)=>index+1)
   .every(hole=>!!pairMapForHole(routes,hole)||!!reviewed?.images[hole]);
 const lookUp = !!localRound && !selectedCourse && !nationalLayout&&!nationalPending&&!alternate && !allHolesCovered &&
  (productionGolfEnabled || golfMemberBetaEnabled) && (openGolfCourseIdFromKey(key)!==undefined || directoryMapKey.test(key));
 const request = lookUp ? JSON.stringify([localRound.memberId,localRound.id,key,name,attempt]) : undefined;
 const [result,setResult] = useState<{request:string;selection:MapSelection}>();
 useEffect(()=>{
  if (!request || !name || !sessionCurrent()) return;
  const controller = new AbortController();
  void restoreDirectoryMaps(key,name,controller.signal).then(selection=>{
   if (!controller.signal.aborted && sessionCurrent()) setResult({request,selection});
  });
  return ()=>controller.abort();
 },[request,key,name,sessionCurrent]);
 const resolved = request && result?.request === request ? result.selection : undefined;
 const resolvedRoutes=routes.length?[...routes,...(resolved?.routes??[]).filter(route=>
  !routes.some(savedRoute=>savedRoute.teeOffset===route.teeOffset))]:resolved?.routes;
 return {
  courseId:alternate??resolved?.courseId, routes:resolvedRoutes,
  layout:nationalLayout??resolved?.layout, publicCourseId:resolved?.publicCourseId, reviewed,
  loading:nationalPending||!!request && !resolved, retryable:resolved?.retryable,
 };
}
