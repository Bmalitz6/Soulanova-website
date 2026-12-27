import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useMemo,useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {openGolfCourseId} from './openGolfHoleDiagrams';
import {decodeNationalCoursePack,fetchNationalCoursePack,nationalCourseLayout,nationalMapIdentity,nationalPackMatchesCourse,nationalPreviewOrigin,type NationalCoursePack,type NationalCourseReference} from './nationalCoursePack';
import {bundledNationalTestFlight,readBundledNationalPack} from './bundledNationalCourse';
import {hostedNationalCourseEnabled,readHostedNationalPack} from './hostedNationalCourse';
import {useGolfCoreScorecard} from './golfCoreScorecard';
import {useAustriaScorecard} from '../memberCourses/useAustriaScorecard';
import {golfbertDirectoryMap} from './golfbertPreview';

// Only independent public OSM geometry and club-published card facts are cached.
// The member's encrypted round stores a versioned reference, not a copy of the
// whole pack in every completed scorecard.
const cacheKey='soulgolf:national-course-packs:v1';
const maxEntries=12,maxStorageCharacters=350_000;
let writes=Promise.resolve();

async function readCache():Promise<NationalCoursePack[]>{
 try{
  const raw=JSON.parse(await AsyncStorage.getItem(cacheKey)??'[]');
  if(!Array.isArray(raw))return [];
  return raw.slice(0,maxEntries).flatMap(value=>{
   const id=value?.identity?.publicCourseId;
   const pack=typeof id==='string'?decodeNationalCoursePack(value,id):null;
   return pack?[pack]:[];
  });
 }catch{return [];}
}

async function storePack(pack:NationalCoursePack){
 writes=writes.catch(()=>{}).then(async()=>{
  const entries=[pack,...(await readCache()).filter(row=>row.revision!==pack.revision||row.identity.publicCourseId!==pack.identity.publicCourseId)].slice(0,maxEntries);
  while(entries.length>1&&JSON.stringify(entries).length>maxStorageCharacters)entries.pop();
  if(JSON.stringify(entries).length<=maxStorageCharacters)await AsyncStorage.setItem(cacheKey,JSON.stringify(entries));
 });
 await writes.catch(()=>{});
}

export async function restoreNationalCoursePack(reference:NationalCourseReference,signal?:AbortSignal,memberId?:string):Promise<NationalCoursePack|null>{
 if(hostedNationalCourseEnabled()&&!memberId)return null;
 await writes.catch(()=>{});
 if(signal?.aborted)return null;
 const existing=(await readCache()).find(pack=>pack.identity.publicCourseId===reference.publicCourseId&&pack.revision===reference.revision);
 if(existing)return existing;
 // A round started with the previous internal snapshot can restore that exact revision offline.
 const bundled=readBundledNationalPack(reference.publicCourseId,reference.revision);
 if(bundled)return signal?.aborted?null:bundled;
 if(hostedNationalCourseEnabled()){
  if(!memberId)return null;
  const result=await readHostedNationalPack(reference.publicCourseId,memberId,reference.revision,signal);
  if(result.kind==='available'&&!signal?.aborted){await storePack(result.pack);return signal?.aborted?null:result.pack;}
  if(result.kind==='missing'||result.kind==='denied'||signal?.aborted)return null;
 }
 if(bundledNationalTestFlight())return null;
 const origin=nationalPreviewOrigin();
 if(!origin||signal?.aborted)return null;
 const pack=await fetchNationalCoursePack(origin,reference.publicCourseId,signal).catch(()=>null);
 if(!pack||pack.revision!==reference.revision||signal?.aborted)return null;
 await storePack(pack);
 return signal?.aborted?null:pack;
}

export function useNationalCoursePack(course:DiscoveryCourse|undefined,enabled:boolean,memberId?:string){
 const id=enabled&&course?openGolfCourseId(course)?.toLowerCase():undefined;
 const origin=nationalPreviewOrigin();
 const bundled=bundledNationalTestFlight();
 const hosted=hostedNationalCourseEnabled();
 const fallbackIdentity=useMemo(()=>enabled&&hosted&&memberId&&!id&&course&&golfbertDirectoryMap(course)&&
  !course.course?.demo&&(course.countryCode??course.course?.countryCode??'US').toUpperCase()==='US'
  ?nationalMapIdentity(course.name,course.city,course.state,course.zip??course.course?.postalCode):undefined,
 [course,enabled,hosted,id,memberId]);
 const requestKey=course&&(id||fallbackIdentity)&&(origin||bundled||hosted)&&(!hosted||memberId)
  ?JSON.stringify([memberId,id??course.key,course.name,course.city,course.state,course.zip,fallbackIdentity]):undefined;
 // Revisiting the same layout after leaving it must read the current publication again.
 const request=useMemo(()=>requestKey?{key:requestKey}:undefined,[requestKey]);
 const [result,setResult]=useState<{request:{key:string};pack:NationalCoursePack|null;source?:'hosted'|'cached'|'bundled'|'preview'}>();
 useEffect(()=>{
  if(!request||!course)return;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),hosted?11000:4000);
  let active=true;
  void (async()=>{
   if(fallbackIdentity&&memberId){
    const match=await readHostedNationalPack(fallbackIdentity,memberId,undefined,controller.signal);
    clearTimeout(timeout);
    if(!active)return;
    if(match.kind==='available')await storePack(match.pack);
    if(active)setResult({request,pack:match.kind==='available'?match.pack:null,source:'hosted'});
    return;
   }
   if(!id)return;
   const remote=hosted&&memberId?await readHostedNationalPack(id,memberId,undefined,controller.signal):undefined;
   const pack=remote?.kind==='available'?remote.pack:!hosted&&bundled?readBundledNationalPack(id):origin?await fetchNationalCoursePack(origin,id,controller.signal).catch(()=>null):null;
   clearTimeout(timeout);
   if(!active)return;
   if(pack&&nationalPackMatchesCourse(pack,course)){
    await storePack(pack);
    if(active)setResult({request,pack,source:hosted?'hosted':bundled?'bundled':'preview'});
    return;
   }
   if(remote&&remote.kind!=='unavailable'){setResult({request,pack:null});return;}
   // A single cached, exact identity also works when the device is offline.
   const cached=(await readCache()).find(value=>nationalPackMatchesCourse(value,course));
   const fallback=!cached&&bundled?readBundledNationalPack(id):null;
   if(active)setResult({request,pack:cached??(fallback&&nationalPackMatchesCourse(fallback,course)?fallback:null),source:cached?'cached':'bundled'});
  })().catch(()=>{if(active)setResult({request,pack:null});});
  return()=>{active=false;controller.abort();clearTimeout(timeout);};
 },[request,id,origin,bundled,hosted,course,memberId,fallbackIdentity]);
 const resolvedPack=request&&result?.request===request?result.pack:null;
 const pack=fallbackIdentity?null:resolvedPack;
 const delivery=request&&result?.request===request?result.source:undefined;
 const layout=useMemo(()=>pack?{...nationalCourseLayout(pack),nationalDelivery:delivery}:null,[pack,delivery]);
 const geometryFallback=useMemo(()=>fallbackIdentity&&resolvedPack&&course?{
  ...nationalCourseLayout(resolvedPack),directoryKey:course.key,geometryFallback:true as const,
 }:undefined,[fallbackIdentity,resolvedPack,course]);
 const golfCore=useGolfCoreScorecard(delivery==='hosted'?pack:null,memberId);
 const austria=useAustriaScorecard(enabled?course:undefined,memberId);
 const pending=!!request&&result?.request!==request;
 return {pack,layout:layout??austria.regionalLayout,pending:!fallbackIdentity&&pending,
  geometryFallback,geometryFallbackPending:!!fallbackIdentity&&pending,...golfCore,...austria};
}
