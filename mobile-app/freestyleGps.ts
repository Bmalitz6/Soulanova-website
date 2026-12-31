import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {backgroundSharePoint} from './soulsafeBackground';
import {appendRouteFixes, emptyRoute, routeDistanceMeters, type SoulWalkRoute} from './soulwalkActivityMetrics';

export const GPS_TASK='soulanova-freestyle-gps-v1';
const KEY='soulanova-freestyle-gps-data-v1';
// Guided SoulWalk uses an independent task so treadmill mode and guided resets
// cannot stop an in-progress Freestyle walk or SoulSafe location sharing.
export const GUIDED_GPS_TASK='soulanova-guided-walk-gps-v1';
const GUIDED_KEY='soulanova-guided-walk-gps-data-v1';
type Point={latitude:number;longitude:number;accuracy:number|null;timestamp:number};
type Track={active:boolean;paused:boolean;points:Point[];meters:number};
const empty=():Track=>({active:false,paused:false,points:[],meters:0});
type FreestyleTrack={sessionId:string|null;active:boolean;paused:boolean;startedAt?:number;route:SoulWalkRoute};
const emptyFreestyle=():FreestyleTrack=>({sessionId:null,active:false,paused:false,route:emptyRoute()});
let pending=Promise.resolve();

function queueUpdate(action:()=>Promise<void>) {
 const result=pending.then(action);
 pending=result.catch(()=>{});
 return result;
}

export async function readGps():Promise<FreestyleTrack>{
 try {
  const value=await AsyncStorage.getItem(KEY);
  const track=value?JSON.parse(value) as FreestyleTrack:null;
  return track?.sessionId&&track.route ? track : emptyFreestyle();
 } catch { return emptyFreestyle(); }
}
export function beginGps(sessionId:string){
 return queueUpdate(()=>AsyncStorage.setItem(KEY,JSON.stringify({...emptyFreestyle(),sessionId,active:true,startedAt:Date.now()})));
}
function changeFreestyleGps(sessionId:string,paused:boolean,stop:boolean){
 return queueUpdate(async()=>{
  const track=await readGps();
  if(track.sessionId!==sessionId||!track.active||(!stop&&track.paused===paused))return;
  const route={...track.route,lastFix:null,elevationAnchor:null};
  const startedAt=paused?track.startedAt:Date.now();
  await AsyncStorage.setItem(KEY,JSON.stringify({...track,active:!stop,paused,startedAt,route}));
 });
}
export const setGpsPaused=(sessionId:string,paused:boolean)=>changeFreestyleGps(sessionId,paused,false);
export const stopGps=(sessionId:string)=>changeFreestyleGps(sessionId,true,true);
export function clearGps(sessionId:string){
 return queueUpdate(async()=>{if((await readGps()).sessionId===sessionId)await AsyncStorage.removeItem(KEY)});
}

export function recordFreestyleLocations(locations:readonly Location.LocationObject[],expectedSessionId?:string) {
 return queueUpdate(async()=>{
  const track=await readGps();
  if(!track.sessionId||!track.active||track.paused||(expectedSessionId&&expectedSessionId!==track.sessionId))return;
  const fixes=locations.map(({timestamp,coords})=>({...coords,timestamp}));
  const route=appendRouteFixes(track.route,fixes,track.startedAt);
  await AsyncStorage.setItem(KEY,JSON.stringify({...track,route}));
  const point=route.lastFix;
  if(point&&point.timestamp!==track.route.lastFix?.timestamp&&point.accuracy!==null){
   try{await backgroundSharePoint(point.latitude,point.longitude,point.accuracy,point.timestamp)}catch(e){console.warn('SoulSafe location publish',e)}
  }
 });
}

TaskManager.defineTask(GPS_TASK,async({data,error})=>{
 if(error){console.warn('SoulWalk GPS:',error.message);return}
 const locations=(data as {locations?:Location.LocationObject[]}|undefined)?.locations??[];
 if(locations.length)await recordFreestyleLocations(locations);
});

export async function readGuidedGps():Promise<Track>{
 try{const value=await AsyncStorage.getItem(GUIDED_KEY);return value?JSON.parse(value) as Track:empty()}catch{return empty()}
}
export function beginGuidedGps(){return queueUpdate(()=>AsyncStorage.setItem(GUIDED_KEY,JSON.stringify({...empty(),active:true})))}
export function setGuidedGpsPaused(paused:boolean){return queueUpdate(async()=>{const t=await readGuidedGps();t.paused=paused;t.points=[];await AsyncStorage.setItem(GUIDED_KEY,JSON.stringify(t))})}
export function stopGuidedGps(){return queueUpdate(async()=>{const t=await readGuidedGps();t.active=false;t.paused=true;await AsyncStorage.setItem(GUIDED_KEY,JSON.stringify(t))})}
export function clearGuidedGps(){return queueUpdate(()=>AsyncStorage.removeItem(GUIDED_KEY))}
export async function flushGuidedGps(){await pending}
TaskManager.defineTask(GUIDED_GPS_TASK,async({data,error})=>{
 if(error){console.warn('SoulWalk GPS:',error.message);return}
 const locations=(data as {locations?:Location.LocationObject[]}|undefined)?.locations??[];
 await queueUpdate(async()=>{
  const t=await readGuidedGps();
  if(!t.active||t.paused)return;
  for(const loc of locations){
   const c=loc.coords;
   if(!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||c.accuracy===null||c.accuracy>65)continue;
   const point:Point={latitude:c.latitude,longitude:c.longitude,accuracy:c.accuracy,timestamp:loc.timestamp};
   const last=t.points[t.points.length-1];
   if(last){
    if(point.timestamp<=last.timestamp)continue;
    const meters=routeDistanceMeters(last,point),speed=meters/((point.timestamp-last.timestamp)/1000);
    if(meters>0.8&&speed<=9){t.meters+=meters}
   }
   t.points.push(point);
   try{await backgroundSharePoint(point.latitude,point.longitude,point.accuracy,point.timestamp)}catch(e){console.warn('SoulSafe location publish',e)}
   if(t.points.length>5000)t.points.shift();
  }
  await AsyncStorage.setItem(GUIDED_KEY,JSON.stringify(t));
 }).catch(e=>console.warn('SoulWalk GPS data error',e));
});
