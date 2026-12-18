import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useMemo,useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {openGolfCourseId} from './openGolfHoleDiagrams';
import {decodeNationalCoursePack,fetchNationalCoursePack,nationalCourseLayout,nationalPackMatchesCourse,nationalPreviewOrigin,type NationalCoursePack,type NationalCourseReference} from './nationalCoursePack';
import {bundledNationalTestFlight,readBundledNationalPack} from './bundledNationalCourse';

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

export async function restoreNationalCoursePack(reference:NationalCourseReference,signal?:AbortSignal):Promise<NationalCoursePack|null>{
 await writes.catch(()=>{});
 if(signal?.aborted)return null;
 const existing=(await readCache()).find(pack=>pack.identity.publicCourseId===reference.publicCourseId&&pack.revision===reference.revision);
 if(existing)return existing;
 if(bundledNationalTestFlight())return signal?.aborted?null:readBundledNationalPack(reference.publicCourseId,reference.revision);
 const origin=nationalPreviewOrigin();
 if(!origin||signal?.aborted)return null;
 const pack=await fetchNationalCoursePack(origin,reference.publicCourseId,signal).catch(()=>null);
 if(!pack||pack.revision!==reference.revision||signal?.aborted)return null;
 await storePack(pack);
 return signal?.aborted?null:pack;
}

export function useNationalCoursePack(course:DiscoveryCourse|undefined,enabled:boolean){
 const id=enabled&&course?openGolfCourseId(course)?.toLowerCase():undefined;
 const origin=nationalPreviewOrigin();
 const bundled=bundledNationalTestFlight();
 const request=id&&(origin||bundled)&&course?JSON.stringify([id,course.name,course.city,course.state,course.zip]):undefined;
 const [result,setResult]=useState<{request:string;pack:NationalCoursePack|null}>();
 useEffect(()=>{
  if(!request||!id||!course)return;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),4000);
  let active=true;
  void (async()=>{
   const pack=bundled?readBundledNationalPack(id):origin?await fetchNationalCoursePack(origin,id,controller.signal).catch(()=>null):null;
   clearTimeout(timeout);
   if(!active)return;
   if(pack&&nationalPackMatchesCourse(pack,course)){
    await storePack(pack);
    if(active)setResult({request,pack});
    return;
   }
   // A single cached, exact identity also works when the device is offline.
   const cached=(await readCache()).find(value=>nationalPackMatchesCourse(value,course));
   if(active)setResult({request,pack:cached??null});
  })().catch(()=>{if(active)setResult({request,pack:null});});
  return()=>{active=false;controller.abort();clearTimeout(timeout);};
 },[request,id,origin,bundled,course]);
 const pack=request&&result?.request===request?result.pack:null;
 const layout=useMemo(()=>pack?nationalCourseLayout(pack):null,[pack]);
 return {pack,layout,pending:!!request&&result?.request!==request};
}
