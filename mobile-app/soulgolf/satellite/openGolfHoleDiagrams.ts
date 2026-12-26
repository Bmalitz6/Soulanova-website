import {memberOpenGolf as provider} from '../memberOpenGolf';
import {useEffect,useState} from 'react';
import {ProviderError,openGolfAttribution,publicCourseId} from '../canonical/src/data/openGolf';
import {distanceMeters} from '../canonical/src/domain/golf';
import type {Feature} from '../canonical/src/domain/types';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {OwnerExportLayout} from './ownerExportLayout';
import {readDirectoryOsmCourseLayout,readOsmHoleLayouts} from './osmHoleLayouts';
import {v2CatalogHoleLayouts} from './v2RouteCatalog';

const empty:Readonly<Record<number,OwnerExportLayout|null>>={};
const cache=new Map<string,{layout:OwnerExportLayout|null;expires:number}>();

export function openGolfCourseIdFromKey(key:string) {
 const id=key.startsWith('course:')?key.slice(7):key;
 return publicCourseId.test(id)?id:undefined;
}

export function openGolfCourseId(course:DiscoveryCourse) {
 const id=course.key.startsWith('course:')?openGolfCourseIdFromKey(course.key):undefined;
 return course.source==='course-api'&&id&&(!course.course||
  (course.course.id===id&&course.course.source.startsWith('OpenGolfAPI / ')))?id:undefined;
}

export function openGolfHoleDiagram(id:string,hole:number,features:readonly Feature[]):OwnerExportLayout|null {
 if(!publicCourseId.test(id))return null;
 const paths=features.filter(feature=>feature.properties.hole===hole&&feature.properties.kind==='hole'&&
  feature.properties.source==='OpenGolfAPI / OpenStreetMap (coarse)'&&feature.properties.license==='ODbL-1.0');
 const feature=paths.length===1?paths[0]:undefined;
 if(feature?.geometry.type!=='LineString'||!feature.properties.sourceId||
   feature.geometry.coordinates.length<2||feature.geometry.coordinates.length>300)return null;
 const path=feature.geometry.coordinates.map(([longitude,latitude])=>({latitude,longitude}));
 const length=path.slice(1).reduce((total,point,index)=>total+distanceMeters(path[index],point),0);
 if(!Number.isFinite(length)||length<10||length>1500||distanceMeters(path[0],path[path.length-1])<10)return null;
 return {kind:'opengolf-osm',sourceURL:'https://api.opengolfapi.org/api/v1/features',
  sourceHash:feature.properties.sourceId,attribution:openGolfAttribution,holeNumbers:[hole],paths:new Map([[hole,path]])};
}

export function useOpenGolfHoleDiagrams(courseId:string|undefined,holes:readonly number[],retry=0,directoryCourse?:DiscoveryCourse) {
 const requested=[...new Set(holes)].filter(hole=>Number.isInteger(hole)&&hole>=1&&hole<=36).slice(0,5).join(',');
 const [result,setResult]=useState<{courseId:string;diagrams:Readonly<Record<number,OwnerExportLayout|null>>}>();
 const [finished,setFinished]=useState<{key:string;retryable:boolean}>();
 const requestKey=JSON.stringify([courseId,requested,retry]);
 useEffect(()=>{
  if(!courseId||!publicCourseId.test(courseId)||!requested)return;
  const controller=new AbortController();
  let retryable=false;
  void (async()=>{
   const staged=v2CatalogHoleLayouts(courseId);
   for(const hole of requested.split(',').map(Number)){
    const key=courseId+':'+hole;
    const hit=cache.get(key);
    let layout:OwnerExportLayout|null;
    if(staged?.has(hole))layout=staged.get(hole)??null;
    else if(hit&&hit.expires>Date.now()&&(hit.layout||!retry))layout=hit.layout;
    else{
     layout=null;
     try{
      const features=await provider.holeFeatures(courseId,hole,controller.signal);
      if(controller.signal.aborted)return;
      layout=openGolfHoleDiagram(courseId,hole,features);
     }catch(error){
      if(controller.signal.aborted)return;
      if(error instanceof ProviderError&&![401,403,404].includes(error.status))retryable=true;
     }
     if(!layout){
      try{
       const directoryLayout=directoryCourse&&openGolfCourseId(directoryCourse)===courseId
        ?await readDirectoryOsmCourseLayout(directoryCourse).catch(()=>null):null;
       if(controller.signal.aborted)return;
       layout=directoryLayout?directoryLayout.paths.has(hole)?directoryLayout:null:(await readOsmHoleLayouts(courseId)).get(hole)??null;
      }catch(error){
       if(controller.signal.aborted)return;
       if(error instanceof ProviderError&&![401,403,404].includes(error.status))retryable=true;
       continue;
      }
     }
     if(controller.signal.aborted)return;
     cache.delete(key);
     cache.set(key,{layout,expires:Date.now()+(layout?600000:60000)});
     if(cache.size>240)cache.delete(cache.keys().next().value!);
    }
    if(!controller.signal.aborted)setResult(previous=>({courseId,diagrams:{
     ...(previous?.courseId===courseId?previous.diagrams:empty),[hole]:layout,
    }}));
   }
  })().finally(()=>{if(!controller.signal.aborted)setFinished({key:requestKey,retryable});});
  return()=>controller.abort();
 },[courseId,requested,retry,requestKey,directoryCourse]);
 return {diagrams:result?.courseId===courseId?result?.diagrams??empty:empty,
  loading:!!courseId&&!!requested&&finished?.key!==requestKey,
  retryable:!!courseId&&!!requested&&finished?.key===requestKey&&finished.retryable};
}
