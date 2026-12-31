import { premiumStyles } from './design/styles';
import { freestyleLocation } from './ownedLocation';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,AppState,Linking,Modal,Platform,ScrollView,StyleSheet,Switch,Text,TextInput,TouchableOpacity,View} from 'react-native';
import {Pedometer} from 'expo-sensors';
import {supabase} from './supabase';
import type {Session} from '@supabase/supabase-js';
import SoulSafe from './SoulSafe';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MemberScreen from './MemberScreen';
import WatchConnectionPanel from './WatchConnectionPanel';
import {FreestyleSignInRequired,readForCurrentFreestyleMember,restoredFreestyleUser} from './freestylePersistence';
import {createSoulWalkSessionId,insertSoulWalkOnce,type SoulWalkRow} from './soulwalkPersistence';
import {endBackgroundShare} from './soulsafeBackground';
import * as Location from 'expo-location';
import {GPS_TASK,beginGps,readGps,setGpsPaused,stopGps,clearGps,recordFreestyleLocations} from './freestyleGps';
import {allowSoulWalkMusicPlayback,launchMirroredWatchWorkout,readLatestWatchSnapshot,readWatchConnection,resumeSoulWalkMusicPlayback,retryWatchConnection,sendMirroredWorkoutCommand,subscribeWatchWorkout,type WatchEvent} from './watchWorkoutBridge';
import {acquireWatchStart,isLiveWatchWorkout,reconcilePhoneWatchSnapshot,watchCanLaunchMirroredWorkout,watchCanStartFromPhone,type WatchConnectionStatus,type WatchWorkoutSnapshot} from './watchWorkoutSyncCore';
import {selectFreestyleDistance} from './freestyleDistance';
import SoulWalkActivityStats, {type WorkoutDetails} from './SoulWalkActivityStats';
import {activityHealthSource, authorizeActivityHealth, readActivityHealth, type ActivityHealth} from './soulwalkHealth';
import {METERS_PER_MILE,addSplitProgress,completedSplits,emptyRoute,emptySplits,heartRateSummary,isSoulWalkActivity,workoutLabel,
 type HeartReading,type SoulWalkActivity,type WorkoutInterval} from './soulwalkActivityMetrics';
const draftKey='soulanova-freestyle-completed-v1';
const activeDraftKey='soulanova-freestyle-active-v2';
type ActiveDraft={id:string;owner:string|null;activity:SoulWalkActivity;phoneOnly:boolean;
 started:number|null;segments:WorkoutInterval[];checkpoint:number};
let draftWrites=Promise.resolve();
function storeDraft(value:string,key=draftKey){
 draftWrites=draftWrites.catch(()=>{}).then(()=>key===draftKey
  ? AsyncStorage.multiSet([[draftKey,value],[activeDraftKey,'null']])
  : AsyncStorage.setItem(key,value));
 return draftWrites;
}

const teal='#086B63';
const errorDetails=(e:unknown):string=>{
 if(e&&typeof e==='object'){
  const x=e as {message?:unknown;code?:unknown;details?:unknown;hint?:unknown};
  const parts=[x.code,x.message,x.details,x.hint].filter(v=>typeof v==='string'&&v.length>0);
  if(parts.length)return parts.join(' · ');
 }
 if(e instanceof Error&&typeof e.message==='string'&&e.message)return e.message;
 try{return JSON.stringify(e)??'Unknown error'}catch{return 'Unknown error'}

};
export default function FreeWalkScreen({onBack}:{onBack:()=>void}){
 const [activity,setActivity]=useState<SoulWalkActivity>('outdoor-walk'),[running,setRunning]=useState(false),[done,setDone]=useState(false),[seconds,setSeconds]=useState(0),[busy,setBusy]=useState(false);
 const activityRef=useRef<SoulWalkActivity>('outdoor-walk');
 const kind=activity==='outdoor-walk'?'Walk':'Run';
 const indoor=activity==='indoor-run';
 const chooseActivity=(value:SoulWalkActivity)=>{activityRef.current=value;setActivity(value)};
 const [phoneOnly,setPhoneOnly]=useState(false);
 const phoneOnlyRef=useRef(false);
 const [phoneAutoplay,setPhoneAutoplay]=useState<Partial<Record<SoulWalkActivity,boolean>>>({});
 const [musicMessage,setMusicMessage]=useState('');
 const [musicBusy,setMusicBusy]=useState(false);
 const [treadmillMiles,setTreadmillMiles]=useState('');
 const [route,setRoute]=useState(emptyRoute);
 const [watchSplits,setWatchSplits]=useState(emptySplits);
 const [watchHeart,setWatchHeart]=useState<HeartReading[]>([]);
 const [health,setHealth]=useState<ActivityHealth|null>(null);
 const [intervals,setIntervals]=useState<WorkoutInterval[]>([]);
 const [maxBpm,setMaxBpm]=useState('');
 const [completedAt,setCompletedAt]=useState<number|null>(null);
 const [restoredDetails,setRestoredDetails]=useState<WorkoutDetails|null>(null);
 const [historyDetails,setHistoryDetails]=useState<{id:string;details:WorkoutDetails}|null>(null);
 const healthAuthorized=useRef(false);
 const gpsSubscription=useRef<Location.LocationSubscription|null>(null);
 const finishLock=useRef<string|null>(null);
 const pendingRow=useRef<SoulWalkRow|null>(null);
 const healthReadLock=useRef(false);
 const [phoneSteps,setPhoneSteps]=useState<number|null>(null);
 const [pedometerStatus,setPedometerStatus]=useState('Phone step counting will start with your walk.');
 const phoneReadLock=useRef(false);
 const refreshPhoneSteps=async()=>{
  if(Platform.OS!=='ios'||phoneReadLock.current)return;
  if(!active.current&&!segments.current.length)return;
  phoneReadLock.current=true;
  try{
   const intervals=[...segments.current];if(active.current)intervals.push({start:active.current,end:Date.now()});
   let total=0;
   for(const span of intervals){
    if(span.end<=span.start)continue;
    const data=await Pedometer.getStepCountAsync(new Date(span.start),new Date(span.end));
    total+=data.steps;
   }
   if(pendingRow.current)return;
   setPhoneSteps(Math.round(total));
   setPedometerStatus('Steps from this iPhone’s motion sensor; your watch may report a different number.');
  }catch(e){setPedometerStatus('Phone step count not available: '+(e instanceof Error?e.message:String(e)))}
  finally{phoneReadLock.current=false}
 };
 // Async sensor refresh updates React state after the effect has yielded to the event loop.
 useEffect(()=>{
  if(!running&&!done)return;
  void Promise.resolve().then(refreshPhoneSteps);
  if(!running)return;
  const timer=setInterval(()=>{void refreshPhoneSteps()},6000);
  return()=>clearInterval(timer);
 },[running,done]);
 const [manualSteps,setManualSteps]=useState('');
 const [results,setResults]=useState<{steps:number|null;miles:number|null}|null>(null),[message,setMessage]=useState('No set duration. Play music in your favorite app while you move.');
 const active=useRef<number|null>(null),segments=useRef<WorkoutInterval[]>([]);
 const [saving,setSaving]=useState(false),[saved,setSaved]=useState(false),[saveMessage,setSaveMessage]=useState('');
 const [gpsEnabled,setGpsEnabled]=useState(false),[gpsMiles,setGpsMiles]=useState(0),[gpsMessage,setGpsMessage]=useState('Your route will appear as you move.'),[gpsBusy,setGpsBusy]=useState(false);
 const savingLock=useRef(false);
 const [currentWalkSessionId,setCurrentWalkSessionId]=useState(()=>createSoulWalkSessionId());
 const walkId=useRef(currentWalkSessionId),walkOwner=useRef<string|null>(null);
 const [rowLocked,setRowLocked]=useState(false);
 const [draftReady,setDraftReady]=useState(false),[authOpen,setAuthOpen]=useState(false),[authEmail,setAuthEmail]=useState<string|null>(null);
 const [recent,setRecent]=useState<{id:string;activity_type:string;environment:string|null;duration_seconds:number;steps:number|null;distance_miles:number|null;created_at:string;completed_at:string|null}[]>([]);
 const [refreshBusy,setRefreshBusy]=useState(false);
 const [watchConnection,setWatchConnection]=useState<WatchConnectionStatus>({supported:false,activated:false,paired:false,appInstalled:false,reachable:false});
 const [watchConnectionUpdatedAt,setWatchConnectionUpdatedAt]=useState(0),[watchRetrying,setWatchRetrying]=useState(false),[watchStartIssue,setWatchStartIssue]=useState('');
 const [watchSnapshot,setWatchSnapshot]=useState<WatchWorkoutSnapshot|null>(null);
 const [watchStarting,setWatchStarting]=useState(false);
 const pendingWatchSession=useRef<string|null>(null),trackingInitialized=useRef(false);
 const lastWatchRevision=useRef<{sessionId:string;revision:number}|null>(null);
 const watchWaitStartedAt=useRef<number|null>(null);
 const watchWaitTimedOut=useRef(false);
 const phoneRunningRef=useRef(false),phoneDoneRef=useRef(false),watchStartingRef=useRef(false),gpsEnabledRef=useRef(false);
 const watchSnapshotHandler=useRef<(snapshot:WatchWorkoutSnapshot)=>void>(()=>{});
 const watchStartPending=useRef(false);
 const [historyError,setHistoryError]=useState('');
 useEffect(()=>{phoneRunningRef.current=running;phoneDoneRef.current=done;watchStartingRef.current=watchStarting;gpsEnabledRef.current=gpsEnabled},[running,done,watchStarting,gpsEnabled]);
 const activeMemberId=useRef<string|null>(null),historyRequest=useRef(0);
 const loadRecent=async(expectedUserId:string|null=activeMemberId.current)=>{
  const client=supabase;
  if(!client||!expectedUserId)return;
  const request=++historyRequest.current;
  setRefreshBusy(true);setHistoryError('');
  try{
   const user=await restoredFreestyleUser(client.auth);
   if(activeMemberId.current===null)activeMemberId.current=user.id;
   if(activeMemberId.current!==user.id)throw Error('The signed-in account changed. Sign in again before loading this activity history.');
   if(user.id!==expectedUserId||activeMemberId.current!==expectedUserId||request!==historyRequest.current)return;
   const rows=await readForCurrentFreestyleMember(
    ()=>request===historyRequest.current&&activeMemberId.current===expectedUserId,
    async()=>{
     const {data,error}=await client.from('freestyle_sessions').select('id,activity_type,environment,duration_seconds,steps,distance_miles,created_at,completed_at').eq('user_id',expectedUserId).order('created_at',{ascending:false}).limit(5);
     if(error)throw error;
     const verified=await restoredFreestyleUser(client.auth);
     return verified.id===expectedUserId?data??[]:null;
    }
   );
   if(rows!==null&&request===historyRequest.current&&activeMemberId.current===expectedUserId)setRecent(rows);
  }catch(e){if(request===historyRequest.current&&activeMemberId.current===expectedUserId)setHistoryError('History unavailable: '+errorDetails(e))}
  finally{if(request===historyRequest.current)setRefreshBusy(false)}
 };
 useEffect(()=>{
  let mounted=true,authEventReceived=false;
  const applySession=(session:Session|null)=>{
   if(!mounted)return;
   const nextId=session?.user.id??null;
   if(nextId!==activeMemberId.current){
    activeMemberId.current=nextId;historyRequest.current++;
    setRecent([]);setHistoryDetails(null);setHistoryError('');setRefreshBusy(false);setMaxBpm('');setPhoneAutoplay({});setMusicMessage('');
    if(nextId)void AsyncStorage.getItem('soulanova-walk-max-bpm:'+nextId).then(value=>{
     if(mounted&&activeMemberId.current===nextId&&value)setMaxBpm(value);
    }).catch(()=>{});
    if(nextId&&Platform.OS==='ios')void AsyncStorage.getItem('soulanova-walk-music:'+nextId).then(value=>{
     if(mounted&&activeMemberId.current===nextId&&value)setPhoneAutoplay(JSON.parse(value));
    }).catch(()=>{});
    if(nextId)void loadRecent(nextId);
   }
   setAuthEmail(session?.user.email??null);
  };
  const client=supabase;
  if(!client)return()=>{mounted=false};
  const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{authEventReceived=true;applySession(session)});
  void client.auth.getSession().then(({data})=>{if(!authEventReceived)applySession(data.session)}).catch(()=>{if(mounted&&!authEventReceived)applySession(null)});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- invalidate pending history I/O on screen unmount
  return()=>{mounted=false;historyRequest.current++;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
  let mounted=true;
  void (async()=>{
   try{
    await draftWrites.catch(()=>{});
    const [raw,rawActive,memberSession]=await Promise.all([AsyncStorage.getItem(draftKey),AsyncStorage.getItem(activeDraftKey),supabase?.auth.getSession()]);
    if(!mounted)return;
    const member=memberSession?.data.session?.user.id??null;
    const activityDraft=rawActive?JSON.parse(rawActive) as ActiveDraft:null;
    if(activityDraft&&activityDraft.owner===member&&isSoulWalkActivity(activityDraft.activity)&&typeof activityDraft.id==='string'
     &&Number.isFinite(activityDraft.checkpoint)&&Array.isArray(activityDraft.segments)){
     const track=await readGps();
     if(!mounted)return;
     const matchingTrack=track.sessionId===activityDraft.id;
     const lastRecordedAt=matchingTrack?track.route.lastFix?.timestamp??0:0;
     const checkpoint=Math.max(activityDraft.checkpoint,lastRecordedAt);
     const spans=[...activityDraft.segments];
     if(activityDraft.started&&activityDraft.started<checkpoint)spans.push({start:activityDraft.started,end:checkpoint});
     if(matchingTrack&&track.active)await setGpsPaused(activityDraft.id,true);
     if(!mounted)return;
     walkId.current=activityDraft.id;setCurrentWalkSessionId(activityDraft.id);
     walkOwner.current=activityDraft.owner;chooseActivity(activityDraft.activity);
     phoneOnlyRef.current=activityDraft.phoneOnly;setPhoneOnly(activityDraft.phoneOnly);
     segments.current=spans;setIntervals(spans);
     setSeconds(Math.round(spans.reduce((total,span)=>total+span.end-span.start,0)/1000));
     if(matchingTrack){setRoute(track.route);setGpsMiles(track.route.meters/METERS_PER_MILE);setGpsEnabled(true)}
     setMessage('Workout recovered. Resume to keep recording, or finish to save.');
     return;
    }
    if(raw){
     const d=JSON.parse(raw);
     if(!mounted)return;
     if(d&&d.version===1&&(!d.owner||d.owner===member)&&typeof d.id==='string'&&Number.isFinite(d.seconds)&&d.seconds>0&&(d.kind==='Walk'||d.kind==='Run')){
      walkId.current=d.id;setCurrentWalkSessionId(d.id);walkOwner.current=d.owner??null;pendingRow.current=d.row??null;setRowLocked(!!d.row);
      chooseActivity(isSoulWalkActivity(d.activity)?d.activity:d.kind==='Run'?'outdoor-run':'outdoor-walk');
      setSeconds(d.seconds);setPhoneSteps(d.phoneSteps??null);setManualSteps(d.manualSteps??'');
      setCompletedAt(d.completedAt??null);setTreadmillMiles(d.treadmillMiles??'');setRestoredDetails(d.details??null);
      setResults(d.results??null);setGpsMiles(d.gpsMiles??0);setGpsEnabled(d.gpsEnabled===true);setSaved(d.saved===true);setDone(true);
      setSaveMessage(d.saved?'Previously saved activity restored.':'Completed activity restored from this phone.');
     }
    }
   }catch{if(mounted)setSaveMessage('Could not restore the local activity draft.');}
   finally{if(mounted)setDraftReady(true);}
  })();
  return()=>{mounted=false};
 },[]);
 const saveFreestyle=async()=>{
  if(!draftReady||!done||saved||savingLock.current)return;
  if(!supabase){setSaveMessage('Account connection unavailable.');return;}
  savingLock.current=true;setSaving(true);setSaveMessage('');
  try{
   const user=await restoredFreestyleUser(supabase.auth);
   if(activeMemberId.current===null)activeMemberId.current=user.id;
   if(activeMemberId.current!==user.id)throw Error('The signed-in account changed. Sign in to the account that started this activity.');
   if(walkOwner.current&&walkOwner.current!==user.id)throw Error('Sign in to the same account that started this activity. Your walk is kept on this phone.');
   walkOwner.current=user.id;
   if(!pendingRow.current){
    const steps=manualSteps.trim()?Number(manualSteps.trim()):phoneSteps??results?.steps??null;
    if(steps!==null&&(!Number.isInteger(steps)||steps<0||steps>150000))throw Error('Enter a valid step count.');
    if(indoor&&treadmillMiles.trim()&&manualMiles===null)throw new Error('Enter a valid treadmill distance in miles.');
    // Health readings and zone settings stay on the recording device.
    const privateRoute={...details,averageBpm:null,peakBpm:null,zoneSeconds:[],zoneMaxBpm:null};
    pendingRow.current={id:walkId.current,user_id:user.id,activity_type:kind.toLowerCase(),duration_seconds:seconds,
     environment:indoor?'indoor':'outdoor',completed_at:completedAt===null?undefined:new Date(completedAt).toISOString(),
     steps,distance_miles:selectedDistance.miles,distance_source:selectedDistance.storageSource,workout_details:privateRoute};
    setRowLocked(true);
   }
   // Persist the exact ID/payload before any insert, including uncertain network outcomes.
   await storeDraft(JSON.stringify(completedDraft()));
   const client=supabase;
   await insertSoulWalkOnce(pendingRow.current,user.id,{
    currentUser:()=>restoredFreestyleUser(client.auth),
    insert:async(row,signal)=>{const {error}=await client.from('freestyle_sessions').insert(row).abortSignal(signal);return {error};},
    findById:async(id,userId)=>{const {data,error}=await client.from('freestyle_sessions').select('id,user_id').eq('id',id).eq('user_id',userId).maybeSingle();if(error)throw error;return data;},
   });
   const confirmed=await restoredFreestyleUser(client.auth);
   if(confirmed.id!==user.id||activeMemberId.current!==user.id)
    throw new Error('The account changed while this activity was saving. Sign in to the original account to confirm it; retry uses the same activity ID.');
   await storeDraft(JSON.stringify({...completedDraft(),saved:true}));
   setSaved(true);setSaveMessage('Activity saved to your Soulanova account.');
   void loadRecent();
  }catch(e){if(e instanceof FreestyleSignInRequired)setAuthOpen(true);setSaveMessage(e instanceof FreestyleSignInRequired?e.message:'Could not confirm save: '+errorDetails(e)+'. Your activity is kept; retry uses the same activity ID.')}
  finally{setSaving(false);savingLock.current=false}
 };
 useEffect(()=>{
  if(!gpsEnabled||done)return;
  const refresh=()=>{void readGps().then(track=>{
   if(track.sessionId===currentWalkSessionId){setRoute(track.route);setGpsMiles(track.route.meters/METERS_PER_MILE)}
  })};
  const timer=setInterval(refresh,2000);return()=>clearInterval(timer);
 },[gpsEnabled,done,currentWalkSessionId]);
 const manualDistance=Number(treadmillMiles.trim().replace(',','.'));
 const manualMiles=treadmillMiles.trim()&&Number.isFinite(manualDistance)&&manualDistance>0&&manualDistance<=1000?manualDistance:null;
 const trackedDistance=selectFreestyleDistance({currentSessionId:currentWalkSessionId,watchSessionId:watchSnapshot?.sessionId??null,
  watchState:watchSnapshot?.state??null,watchMiles:watchSnapshot?.miles,gpsEnabled:!indoor&&gpsEnabled,gpsMiles:indoor?0:gpsMiles,healthMiles:results?.miles});
 const selectedDistance=indoor&&manualMiles!==null?{miles:manualMiles,label:'Treadmill',storageSource:'treadmill'}:trackedDistance;
 const configuredBpm=Number(maxBpm);
 const zoneMaxBpm=configuredBpm>=80&&configuredBpm<=250?configuredBpm:null;
 const pulse=heartRateSummary(health?.heartRate.length?health.heartRate:watchHeart,intervals,zoneMaxBpm);
 const details:WorkoutDetails=restoredDetails??{version:1,route:indoor?[]:route.legs,
  splits:completedSplits(trackedDistance.label==='Apple Watch'||indoor?watchSplits:route,done),elevationGainMeters:indoor?null:route.elevationGainMeters,
  averageBpm:pulse.averageBpm,peakBpm:pulse.maxHeartRate,zoneMaxBpm,zoneSeconds:pulse.zoneSeconds};
 const draftPayload=done?JSON.stringify({kind,activity,seconds,phoneSteps,manualSteps,results,gpsMiles,gpsEnabled,saved,completedAt,treadmillMiles,details}):null;
 const completedDraft=()=>({version:1,id:walkId.current,owner:walkOwner.current,row:pendingRow.current,
  kind,activity,seconds,phoneSteps,manualSteps,results,gpsMiles,gpsEnabled,saved,completedAt,treadmillMiles,details});
 useEffect(()=>{
  if(!draftReady||!draftPayload)return;
  const draft=JSON.parse(draftPayload);
  void storeDraft(JSON.stringify({...draft,version:1,id:walkId.current,owner:walkOwner.current,row:pendingRow.current})).catch(()=>setSaveMessage('Local draft could not be stored. Keep this screen open until saved.'));
 },[draftReady,draftPayload]);
 const requestRoutePermission=async()=>{
  let foreground=await Location.getForegroundPermissionsAsync();
  if(!foreground.granted)foreground=await Location.requestForegroundPermissionsAsync();
  if(!foreground.granted)return null;
  const available=await Location.isBackgroundLocationAvailableAsync();
  if(available){
   try{
    const background=await Location.getBackgroundPermissionsAsync();
    if(background.granted||(background.canAskAgain&&(await Location.requestBackgroundPermissionsAsync()).granted))return 'background';
   }catch{/* Foreground tracking still works. */}
  }
  return 'foreground';
 };
 const changeZoneMax=(value:string)=>{
  setMaxBpm(value);
  const member=activeMemberId.current;
  if(member)void AsyncStorage.setItem('soulanova-walk-max-bpm:'+member,value).catch(()=>{});
 };
 const loadWorkoutDetails=async(id:string)=>{
  if(historyDetails?.id===id){setHistoryDetails(null);return}
  const client=supabase,owner=activeMemberId.current;
  if(!client||!owner)return;
  const {data,error}=await client.from('freestyle_sessions').select('workout_details').eq('user_id',owner).eq('id',id).maybeSingle();
  if(activeMemberId.current!==owner)return;
  if(error){setHistoryError('Workout details unavailable.');return}
  if(!data?.workout_details){setHistoryError('This activity has no saved route or mile splits.');return}
  setHistoryError('');setHistoryDetails({id,details:data.workout_details as WorkoutDetails});
 };
 const elapsed=()=>Math.round((segments.current.reduce((a,s)=>a+s.end-s.start,0)+(active.current?Date.now()-active.current:0))/1000);
 function checkpointActivity(){
  if(finishLock.current||phoneDoneRef.current)return;
  const draft:ActiveDraft={id:walkId.current,owner:walkOwner.current,activity:activityRef.current,phoneOnly:phoneOnlyRef.current,
   started:active.current,segments:segments.current,checkpoint:Date.now()};
  void storeDraft(JSON.stringify(draft),activeDraftKey).catch(()=>{});
 }
 useEffect(()=>{
  if(!running)return;
  let ticks=0;
  const id=setInterval(()=>{setSeconds(elapsed());if(++ticks%10===0)checkpointActivity()},1000);
  return()=>clearInterval(id);
 },[running]);
 // Refs and wall-clock reads here are confined to explicit user/event transitions.
 const start=(watchSeconds=0)=>{
  if(active.current)return;
  const priorSeconds=segments.current.reduce((total,segment)=>total+segment.end-segment.start,0)/1000;
  // eslint-disable-next-line react-hooks/immutability, react-hooks/purity -- explicit tracking transition, not render logic.
  active.current=Date.now()-Math.max(0,watchSeconds-priorSeconds)*1000;
  phoneRunningRef.current=true;
  if(watchSeconds>0)setSeconds(watchSeconds);
  setRunning(true);
  checkpointActivity();
 };
 function pause(){
  if(active.current){
   // The pause event closes the active interval in the workout clock.
   // eslint-disable-next-line react-hooks/purity, react-hooks/immutability
   segments.current=[...segments.current,{start:active.current,end:Date.now()}];
   // eslint-disable-next-line react-hooks/immutability
   active.current=null;
  }
  setIntervals([...segments.current]);phoneRunningRef.current=false;setSeconds(elapsed());setRunning(false);
  if(segments.current.length&&!finishLock.current)checkpointActivity();
 }
 function clearIntervals(){
  // These refs are reset only by the explicit discard action.
  // eslint-disable-next-line react-hooks/immutability
  active.current=null;
  // eslint-disable-next-line react-hooks/immutability
  segments.current=[];
 }
 async function preparePhoneSteps(){
  if(Platform.OS!=='ios')return;
  try{
   if(!await Pedometer.isAvailableAsync()){setPedometerStatus('Phone step sensor unavailable.');return;}
   const permission=await Pedometer.requestPermissionsAsync();
   if(!permission.granted)setPedometerStatus('Motion access is off. Your workout can still be recorded.');
   else await refreshPhoneSteps();
  }catch{setPedometerStatus('Phone step sensor unavailable.');}
 }
 async function allowMusic(){
  setMusicBusy(true);
  try{
   const allowed=await allowSoulWalkMusicPlayback();
   setMusicMessage(allowed?'Music access is ready. Queue a song or playlist in Apple Music.':'Allow Media & Apple Music access in iPhone Settings to use autoplay.');
   return allowed;
  }catch{setMusicMessage('Apple Music access is unavailable.');return false;}
  finally{setMusicBusy(false);}
 }
 async function changeAutoplay(enabled:boolean){
  const option=activityRef.current,member=activeMemberId.current;
  if(enabled&&!await allowMusic())return;
  if(activeMemberId.current!==member)return;
  const settings={...phoneAutoplay,[option]:enabled};
  setPhoneAutoplay(settings);
  if(member)await AsyncStorage.setItem('soulanova-walk-music:'+member,JSON.stringify(settings)).catch(()=>{});
 }
 const reset=()=>{
  setRoute(emptyRoute());setWatchSplits(emptySplits());setIntervals([]);setHealth(null);setWatchHeart([]);setWatchSnapshot(null);
  setTreadmillMiles('');setRestoredDetails(null);setCompletedAt(null);setGpsEnabled(false);
  finishLock.current=null;phoneOnlyRef.current=false;setPhoneOnly(false);
  setWatchStartIssue('');setWatchStarting(false);watchStartingRef.current=false;
  pendingWatchSession.current=null;watchWaitStartedAt.current=null;watchWaitTimedOut.current=false;
  trackingInitialized.current=false;phoneRunningRef.current=false;phoneDoneRef.current=false;setRowLocked(false);
  const id=createSoulWalkSessionId();walkId.current=id;setCurrentWalkSessionId(id);
  walkOwner.current=null;pendingRow.current=null;void storeDraft('null').catch(()=>{});
  setPhoneSteps(null);setManualSteps('');setSaved(false);setSaveMessage('');
  setPedometerStatus('Phone step counting will start with your workout.');
  clearIntervals();setRunning(false);setDone(false);setSeconds(0);setResults(null);setMessage('Ready for another activity.');
 };
 const beginPhoneTracking=async(watchSeconds=0)=>{
  const id=walkId.current;
  const selectedActivity=activityRef.current;
  const shouldPlay=Platform.OS==='ios'&&phoneAutoplay[selectedActivity]===true&&watchSeconds<30&&!segments.current.length&&!active.current;
  start(watchSeconds);
  if(shouldPlay)void resumeSoulWalkMusicPlayback(id).then(status=>{
   if(walkId.current!==id)return;
   if(status==='no-queue')setMusicMessage('Queue a song or playlist in Apple Music to use autoplay.');
   if(status==='access-needed')setMusicMessage('Choose Allow Music Access to enable autoplay.');
  }).catch(()=>setMusicMessage('Apple Music could not start.'));
  if(trackingInitialized.current){
   if(gpsEnabledRef.current)await setGpsPaused(id,false);
   return;
  }
  trackingInitialized.current=true;
  if(selectedActivity==='indoor-run'){
   setGpsMessage('Indoor Run uses watch or treadmill distance.');
   void preparePhoneSteps();
   return;
  }
  setGpsBusy(true);
  try{
   const permission=await requestRoutePermission();
   if(walkId.current!==id||phoneDoneRef.current||!phoneRunningRef.current)return;
   if(!permission){setGpsMessage('Location access is off. Your workout timer is running.');return}
   if(await freestyleLocation.hasStartedLocationUpdatesAsync(GPS_TASK))await freestyleLocation.stopLocationUpdatesAsync(GPS_TASK);
   if(walkId.current!==id||phoneDoneRef.current||!phoneRunningRef.current)return;
   const existing=await readGps();
   if(existing.sessionId===id&&existing.active)await setGpsPaused(id,false);
   else await beginGps(id);
   gpsEnabledRef.current=true;setGpsEnabled(true);
   if(!phoneRunningRef.current||phoneDoneRef.current){await setGpsPaused(id,true);return}
   if(permission==='background'){
    await freestyleLocation.startLocationUpdatesAsync(GPS_TASK,{accuracy:Location.Accuracy.High,distanceInterval:5,
     showsBackgroundLocationIndicator:true,pausesUpdatesAutomatically:false,
     foregroundService:{notificationTitle:'SoulWalk route recording',notificationBody:'Your outdoor workout is in progress'}});
    if(phoneDoneRef.current||walkId.current!==id){
     if(await freestyleLocation.hasStartedLocationUpdatesAsync(GPS_TASK))await freestyleLocation.stopLocationUpdatesAsync(GPS_TASK);
     return;
    }
    setGpsMessage('Recording your outdoor route.');
   }else{
    const subscription=await freestyleLocation.watchPositionAsync({accuracy:Location.Accuracy.High,distanceInterval:5,timeInterval:2500},
     location=>{void recordFreestyleLocations([location],id).catch(()=>{})});
    if(phoneDoneRef.current||walkId.current!==id){subscription.remove();return}
    gpsSubscription.current=subscription;
    setGpsMessage('Recording GPS while SoulWalk is open.');
   }
  }catch(e){
   await stopGps(id).catch(()=>{});gpsEnabledRef.current=false;setGpsEnabled(false);
   setGpsMessage('GPS could not start: '+errorDetails(e));
  }finally{
   setGpsBusy(false);
   if(walkId.current===id&&phoneRunningRef.current)void preparePhoneSteps();
  }
 };
 useEffect(()=>()=>{gpsSubscription.current?.remove();},[]);
 async function finishRoute(id:string){
  gpsSubscription.current?.remove();gpsSubscription.current=null;
  const track=await readGps();
  if(track.sessionId!==id)return;
  await stopGps(id);
  if(await freestyleLocation.hasStartedLocationUpdatesAsync(GPS_TASK))await freestyleLocation.stopLocationUpdatesAsync(GPS_TASK);
  const final=await readGps();
  if(final.sessionId===id&&walkId.current===id){setRoute(final.route);setGpsMiles(final.route.meters/METERS_PER_MILE);}
 }
 async function finishActivity(sessionId:string,secondsFromWatch?:number,stepsFromWatch?:number|null){
  if(finishLock.current===sessionId||sessionId!==walkId.current)return;
  finishLock.current=sessionId;
  // This is the completion timestamp from a button press or an accepted Watch event.
  // eslint-disable-next-line react-hooks/purity
  const finishedAt=Date.now();
  pause();phoneDoneRef.current=true;
  if(secondsFromWatch!==undefined)setSeconds(secondsFromWatch);
  if(stepsFromWatch!==undefined)setPhoneSteps(stepsFromWatch);
  else void refreshPhoneSteps();
  try{await finishRoute(sessionId)}catch{setGpsMessage('The last route points could not be retrieved.')}
  if(walkId.current!==sessionId)return;
  setCompletedAt(finishedAt);setDone(true);setMessage('Workout complete. You can save it to your history.');
  void endBackgroundShare().catch(()=>setMessage('Workout complete. Check SoulSafe to confirm live sharing stopped.'));
 }
 const retryWatch=async()=>{
  if(watchRetrying)return;
  const recoveringExistingSession=pendingWatchSession.current!==null;
  // eslint-disable-next-line react-hooks/purity -- invoked only by the Watch connection Retry action.
  if(recoveringExistingSession){watchWaitStartedAt.current=Date.now();watchWaitTimedOut.current=false}
  setWatchRetrying(true);setWatchStartIssue(recoveringExistingSession?'Checking for the existing Watch session. No new workout will be started.':'');
  try{
   let latest=watchConnection;
   for(let attempt=0;attempt<6;attempt++){
    latest=attempt===0?await retryWatchConnection():await readWatchConnection();
    setWatchConnection(latest);
    // eslint-disable-next-line react-hooks/purity -- this async connection check runs after a user action.
    setWatchConnectionUpdatedAt(Date.now());
    if(watchCanStartFromPhone(latest))break;
    if(attempt<5)await new Promise(resolve=>setTimeout(resolve,700));
   }
   if(!watchCanStartFromPhone(latest))setWatchStartIssue('SoulwalkWatch is still unavailable. Keep it open on the Watch and retry, or choose iPhone-only tracking.');
   if(pendingWatchSession.current){
    const recovered=await readLatestWatchSnapshot();
    if(recovered.snapshot&&(recovered.snapshot.sessionId===pendingWatchSession.current||recovered.snapshot.origin==='iphone'))watchSnapshotHandler.current(recovered.snapshot);
    else setWatchStartIssue('No matching Watch snapshot has reached the iPhone yet. No new workout was started; keep the existing Watch workout open.');
   }
  }catch(e){setWatchStartIssue('Could not refresh the Watch connection: '+(e instanceof Error?e.message:String(e)))}
  finally{setWatchRetrying(false)}
 };
 const startPhoneOnly=()=>{
  if(gpsBusy||!draftReady||phoneDoneRef.current||watchStartingRef.current)return;
  if(!trackingInitialized.current)walkOwner.current=activeMemberId.current;
  phoneOnlyRef.current=true;setPhoneOnly(true);setWatchStartIssue('Using this phone for tracking.');void beginPhoneTracking();
 };
 const gpsStart=async()=>{
  if(gpsBusy||!draftReady||!acquireWatchStart(watchStartPending))return;
  try{
  if(!segments.current.length&&!active.current&&supabase){const {data}=await supabase.auth.getSession();walkOwner.current=data.session?.user.id??null;}
  if(Platform.OS==='ios'&&!phoneOnlyRef.current){
   const isConfirmedWatchResume=watchSnapshot?.sessionId===walkId.current&&watchSnapshot.state==='paused';
   // eslint-disable-next-line react-hooks/purity -- explicit user action records the pending Watch command start time.
   pendingWatchSession.current=walkId.current;watchWaitStartedAt.current=Date.now();watchWaitTimedOut.current=false;watchStartingRef.current=true;setWatchStarting(true);setWatchStartIssue('');
   // This sequence is generated only by the Start button handler.
   const result=isConfirmedWatchResume
    // eslint-disable-next-line react-hooks/purity -- This sequence is generated only by the Resume button handler.
    ?await sendMirroredWorkoutCommand('resume',walkId.current,Date.now())
    :await launchMirroredWatchWorkout(activityRef.current);
   if(isConfirmedWatchResume&&result.snapshot)watchSnapshotHandler.current(result.snapshot);
   if(isConfirmedWatchResume&&result.status!=='acknowledged'){
    const connection=await readWatchConnection().catch(()=>watchConnection);setWatchConnection(connection);
    // eslint-disable-next-line react-hooks/purity -- This runs after a user-started command fails.
    setWatchConnectionUpdatedAt(Date.now());
    if(result.status==='failed'||result.status==='unavailable'){
     pendingWatchSession.current=null;watchWaitStartedAt.current=null;watchWaitTimedOut.current=false;watchStartingRef.current=false;setWatchStarting(false);
     setWatchStartIssue(result.reason||('message' in result?result.message:undefined)||'The Watch rejected Start. No phone-only workout was started.');
    }else setWatchStartIssue('The Watch may have started, but its active state has not arrived yet. Keep this screen open; do not press Start again.');
    return;
   }
   if(!isConfirmedWatchResume&&result.status!=='launched'){
    pendingWatchSession.current=null;watchWaitStartedAt.current=null;watchStartingRef.current=false;setWatchStarting(false);
    setWatchStartIssue(result.reason||'Apple Health could not launch SoulwalkWatch. Choose iPhone-only tracking if you want to continue.');
    return;
   }
   setWatchStartIssue(isConfirmedWatchResume?'Waiting for HealthKit to confirm Resume…':'Apple Health requested SoulwalkWatch. Waiting for its mirrored workout to become active…');
   return;
  }
  await beginPhoneTracking();
  }catch(e){if(active.current){setWatchStartIssue('')}else setWatchStartIssue('Could not start a synced Watch workout: '+(e instanceof Error?e.message:String(e)))}
  finally{watchStartPending.current=false}
 };
 const gpsPause=async()=>{
  if(Platform.OS==='ios'&&!phoneOnlyRef.current){
   // eslint-disable-next-line react-hooks/purity -- invoked only by the Pause button.
   const result=await sendMirroredWorkoutCommand('pause',walkId.current,Date.now());
   if(result.status==='queued'){Alert.alert('Watch pause queued','The phone timer will pause when the Watch confirms its paused state.');return}
   if(result.status!=='acknowledged'){Alert.alert('Watch pause not confirmed',result.reason||result.message||'The Watch may still be recording. Check SoulwalkWatch before continuing.');return}
   if(result.snapshot)watchSnapshotHandler.current(result.snapshot);
  }
  if(active.current)pause();if(gpsEnabledRef.current)await setGpsPaused(walkId.current,true)
 };
 const gpsFinish=async()=>{
  if(Platform.OS==='ios'&&!phoneOnlyRef.current){
   // eslint-disable-next-line react-hooks/purity -- this sequence is generated only by the explicit Finish button action.
   const result=await sendMirroredWorkoutCommand('finish',walkId.current,Date.now());
   if(result.status!=='acknowledged'){Alert.alert('Watch finish not confirmed',result.reason||result.message||'The Watch workout may still be recording. Check SoulwalkWatch before leaving.');return}
   if(result.snapshot)watchSnapshotHandler.current(result.snapshot);
  }
  await finishActivity(walkId.current);
 };
 const gpsReset=async()=>{
  const id=walkId.current;
  try{await finishRoute(id);await clearGps(id);await endBackgroundShare()}
  catch{setGpsMessage('Check SoulSafe to confirm any live sharing stopped.')}
  await storeDraft('null',activeDraftKey).catch(()=>{});
  setGpsMiles(0);reset();
 };
 // eslint-disable-next-line react-hooks/exhaustive-deps -- subscription reads this fresh handler through a stable ref.
 const handleWatchSnapshot=(snapshot:WatchWorkoutSnapshot)=>{
  if(!draftReady)return;
  const priorRevision=lastWatchRevision.current;
  if(priorRevision?.sessionId===snapshot.sessionId&&snapshot.revision<=priorRevision.revision)return;
  const decision=reconcilePhoneWatchSnapshot(walkId.current,pendingWatchSession.current,snapshot,
   !phoneOnlyRef.current&&!trackingInitialized.current&&!phoneRunningRef.current&&!phoneDoneRef.current&&!watchStartingRef.current&&pendingWatchSession.current===null);
  if(decision.action==='ignore'||!decision.snapshot||!decision.sessionId)return;
  lastWatchRevision.current={sessionId:snapshot.sessionId,revision:snapshot.revision};
  if(pendingWatchSession.current&&decision.sessionId!==pendingWatchSession.current)pendingWatchSession.current=decision.sessionId;
  if(decision.sessionId!==walkId.current){walkId.current=decision.sessionId;setCurrentWalkSessionId(decision.sessionId)}
  setWatchSnapshot(decision.snapshot);
  if(!trackingInitialized.current){
   if(decision.snapshot.activity)chooseActivity(decision.snapshot.activity);
   walkOwner.current=activeMemberId.current;
  }
  if(decision.snapshot.miles!==null){
   const meters=decision.snapshot.miles*METERS_PER_MILE;
   if(meters>=0&&meters<=1000*METERS_PER_MILE)setWatchSplits(previous=>addSplitProgress(previous,meters,decision.snapshot!.seconds));
  }
  if(decision.snapshot.state==='active'&&decision.snapshot.heartRate!==null){
   const at=Date.parse(decision.snapshot.updatedAt),bpm=decision.snapshot.heartRate;
   if(Number.isFinite(at)){
    setWatchHeart(previous=>[...previous.slice(-4999),{at,bpm}]);
    if(active.current!==null)setIntervals([...segments.current,{start:active.current,end:at+1}]);
   }
  }
  if(decision.action==='wait'){if(!phoneRunningRef.current){watchStartingRef.current=true;setWatchStarting(true)}return}
  if(decision.action==='start'){
   pendingWatchSession.current=null;watchWaitStartedAt.current=null;watchWaitTimedOut.current=false;watchStartingRef.current=false;setWatchStarting(false);phoneDoneRef.current=false;setWatchStartIssue('');setDone(false);
   if(active.current){
    const priorSeconds=segments.current.reduce((total,segment)=>total+segment.end-segment.start,0)/1000;
    // eslint-disable-next-line react-hooks/immutability, react-hooks/purity -- invoked by an accepted Watch snapshot.
    active.current=Date.now()-Math.max(0,decision.snapshot.seconds-priorSeconds)*1000;
    setSeconds(decision.snapshot.seconds);
   }else void beginPhoneTracking(decision.snapshot.seconds);
   return;
  }
  if(decision.action==='pause'){
   pendingWatchSession.current=null;watchWaitStartedAt.current=null;watchWaitTimedOut.current=false;watchStartingRef.current=false;setWatchStarting(false);setWatchStartIssue('');
   if(active.current)pause();
   setSeconds(decision.snapshot.seconds);
   if(gpsEnabledRef.current)void setGpsPaused(walkId.current,true);
   return;
  }
  if(decision.action!=='finish')return;
  pendingWatchSession.current=null;watchWaitStartedAt.current=null;watchWaitTimedOut.current=false;watchStartingRef.current=false;setWatchStarting(false);setWatchStartIssue('');
  setResults({steps:decision.snapshot.steps,miles:decision.snapshot.miles});
  void finishActivity(decision.sessionId,decision.snapshot.seconds,decision.snapshot.steps);
 };
 useEffect(()=>{watchSnapshotHandler.current=handleWatchSnapshot},[handleWatchSnapshot]);
 useEffect(()=>{
  if(!draftReady)return;
  let current=true;
  void readLatestWatchSnapshot().then(({snapshot})=>{if(current&&snapshot)watchSnapshotHandler.current(snapshot)}).catch(()=>{});
  return()=>{current=false};
 },[draftReady]);
 useEffect(()=>{
  let live=true;
  const refresh=()=>{void readWatchConnection().then(value=>{if(live){setWatchConnection(value);setWatchConnectionUpdatedAt(Date.now());if(watchCanStartFromPhone(value)&&!watchStartingRef.current)setWatchStartIssue('')}}).catch(()=>{})};
  const recoverPendingSnapshot=()=>{
   if(!watchStartingRef.current||AppState.currentState!=='active'||!pendingWatchSession.current)return;
   const startedAt=watchWaitStartedAt.current;
   if(startedAt!==null&&Date.now()-startedAt>=20_000){
    if(!watchWaitTimedOut.current){watchWaitTimedOut.current=true;setWatchStartIssue('No Watch confirmation after 20 seconds. The Watch may still be recording; do not tap Start again. Check the Watch and finish the existing workout there if needed.')}
    return;
   }
   void readLatestWatchSnapshot().then(({snapshot,receipt})=>{
   if(!live||!watchStartingRef.current)return;
   const pending=pendingWatchSession.current;
   if(!pending)return;
   const elapsed=watchWaitStartedAt.current===null?0:Date.now()-watchWaitStartedAt.current;
   if(elapsed>=20_000){
    if(!watchWaitTimedOut.current){watchWaitTimedOut.current=true;setWatchStartIssue('No Watch confirmation after 20 seconds. The Watch may still be recording; do not tap Start again. Check the Watch and finish the existing workout there if needed.')}
    return;
   }
   if(snapshot&&(snapshot.sessionId===pending||snapshot.origin==='iphone')){watchSnapshotHandler.current(snapshot);return}
   if(watchWaitStartedAt.current===null||elapsed<8_000)return;
   if(snapshot){
    setWatchStartIssue(`Native last ${String(receipt.state??snapshot.state)} via ${String(receipt.transport??'unknown')}, but it belongs to a different session. Do not tap Start again.`);
    return;
   }
   const outcome=String(receipt.outcome??'unknown'),state=String(receipt.state??'unknown'),transport=String(receipt.transport??'unknown'),validation=String(receipt.javascriptValidation??'unknown');
   const detail=validation==='rejected'?`JavaScript rejected the native snapshot (${state}, ${transport}).`:outcome==='none'?'The native Watch bridge has not received a workout snapshot yet.':`Native last ${outcome} a ${state} snapshot via ${transport}.`;
   setWatchStartIssue(`${detail} Keep this screen open; do not tap Start again.`);
  }).catch(()=>{})};
  refresh();
  const unsubscribe=subscribeWatchWorkout((event:WatchEvent)=>{
   if(!live)return;
   if(event.type==='connection'){setWatchConnection(event.connection);setWatchConnectionUpdatedAt(Date.now());if(watchCanStartFromPhone(event.connection)&&!watchStartingRef.current)setWatchStartIssue('')}
   else watchSnapshotHandler.current(event.snapshot);
  });
  const appState=AppState.addEventListener('change',state=>{if(state==='active')refresh()});
  let lastStatusRefresh=Date.now();
  const timer=setInterval(()=>{if(AppState.currentState==='active'){if(Date.now()-lastStatusRefresh>=5_000){lastStatusRefresh=Date.now();refresh()}recoverPendingSnapshot()}},1000);
  return()=>{live=false;clearInterval(timer);appState.remove();unsubscribe()};
 },[]);
 const read=useCallback(async(requestPermission=false)=>{
  if(healthReadLock.current||saved||(!requestPermission&&!healthAuthorized.current))return;
  const id=walkId.current;
  healthReadLock.current=true;
  setBusy(true);
  try{
   if(requestPermission){
    await authorizeActivityHealth();
    healthAuthorized.current=true;
   }
   const spans=[...segments.current];
   if(active.current)spans.push({start:active.current,end:Date.now()});
   const result=await readActivityHealth(spans);
   if(walkId.current!==id)return;
   setIntervals(spans);
   setHealth(result);
   setResults(previous=>({steps:result.steps??previous?.steps??null,miles:result.miles??previous?.miles??null}));
   if(requestPermission)setMessage(result.heartRate.length||result.steps!==null||result.vo2Max?'Health readings refreshed.':'No readings have synced yet. Try again after your device syncs.');
  }catch(e){if(requestPermission)setMessage('Could not read health activity: '+errorDetails(e))}
  finally{healthReadLock.current=false;setBusy(false)}
 },[saved]);
 useEffect(()=>{
  if(done){void Promise.resolve().then(()=>read());return;}
  if(!running)return;
  const id=setInterval(()=>{void read()},30000);
  return()=>clearInterval(id);
 },[read,running,done]);
 const openMusic=async(service:'Apple Music'|'Spotify')=>{
   const url=service==='Apple Music'?'https://music.apple.com/':'https://open.spotify.com/';
   try{await Linking.openURL(url)}
   catch{Alert.alert('Unable to open '+service,'Open your music app directly, then return to Soulanova.')}
 };
 const btn=(label:string,press:()=>void,disabled=false)=><TouchableOpacity disabled={disabled} onPress={press} style={[styles.button,disabled&&{opacity:.35}]}><Text style={styles.buttonText}>{label}</Text></TouchableOpacity>;
 const watchStartBlocked=Platform.OS==='ios'&&!phoneOnly&&(!watchCanLaunchMirroredWorkout(watchConnection)||!!watchStartIssue);
 const currentSyncedWorkout=!!watchSnapshot&&watchSnapshot.sessionId===currentWalkSessionId&&isLiveWatchWorkout(watchSnapshot);
 const confirmedWatchResume=watchCanLaunchMirroredWorkout(watchConnection)&&watchSnapshot?.sessionId===currentWalkSessionId&&watchSnapshot.state==='paused';
 return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
  <TouchableOpacity onPress={()=>{if(saving){Alert.alert('Saving activity','Wait for the save result before leaving.');return;}if(running){Alert.alert('Pause first','Pause or finish before leaving.');return;}onBack()}}><Text style={styles.back}>‹ Back to SoulWalk</Text></TouchableOpacity>
  <Text style={styles.title}>Walk or Run</Text>
  <View style={styles.card}><View style={{gap:8}}>{(['outdoor-walk','outdoor-run','indoor-run'] as const).map(option=><TouchableOpacity key={option}
   accessibilityRole="radio" accessibilityState={{checked:activity===option,disabled:running||seconds>0||done||watchStarting}}
   onPress={()=>chooseActivity(option)} disabled={running||seconds>0||done||watchStarting} style={[styles.choice,activity===option&&{borderColor:teal,borderWidth:2}]}>
   <Text style={styles.choiceText}>{workoutLabel(option)}</Text>
  </TouchableOpacity>)}</View>
   <Text style={styles.label}>Choose your music</Text>
   <View style={styles.row}>
     <TouchableOpacity accessibilityRole="button" onPress={()=>{void openMusic('Apple Music')}} style={styles.musicButton}><Text style={styles.musicText}>♫ Apple Music</Text></TouchableOpacity>
     <TouchableOpacity accessibilityRole="button" onPress={()=>{void openMusic('Spotify')}} style={styles.musicButton}><Text style={styles.musicText}>◉ Spotify</Text></TouchableOpacity>
   </View>
   <Text style={styles.note}>Open a playlist, press Play, then return here to start or resume tracking. Other music apps work too.</Text>
   {Platform.OS==='ios'&&<View style={styles.musicSettings}>
    <View style={styles.musicToggle}><Text style={styles.choiceText}>Autoplay Music</Text>
     <Switch accessibilityLabel={`Autoplay Music for ${workoutLabel(activity)}`} value={phoneAutoplay[activity]===true}
      disabled={musicBusy||running||seconds>0} onValueChange={value=>{void changeAutoplay(value)}}/>
    </View>
    <Text style={styles.musicHint}>Resume queued Apple Music for {workoutLabel(activity)} when you start. Audio already playing keeps going.</Text>
    <TouchableOpacity accessibilityRole="button" disabled={musicBusy} onPress={()=>{void allowMusic()}}><Text style={styles.musicText}>Allow Music Access</Text></TouchableOpacity>
    {!!musicMessage&&<Text accessibilityRole="status" style={styles.musicHint}>{musicMessage}</Text>}
   </View>}
   <Text style={styles.label}>Distance · {selectedDistance.label}: {selectedDistance.miles===null?'—':selectedDistance.miles.toFixed(2)+' mi'}</Text>
   {!indoor&&<Text style={styles.note}>Allow location access when you start to record your outdoor route.</Text>}
   {!indoor&&<Text style={styles.note}>{gpsMessage}</Text>}
   <Text style={styles.label}>{workoutLabel(activity)} {done?'completed':running?'in progress':'ready'}</Text>
   {watchSnapshot&&<Text style={styles.note}>{`Apple Watch · ${watchSnapshot.state} · ${watchSnapshot.heartRate===null?'—':Math.round(watchSnapshot.heartRate)+' bpm'} · ${watchSnapshot.miles===null?'—':watchSnapshot.miles.toFixed(2)+' mi'} · ${watchSnapshot.steps===null?'—':watchSnapshot.steps+' steps'}`}</Text>}
   {Platform.OS==='ios'&&<WatchConnectionPanel status={watchConnection} updatedAt={watchConnectionUpdatedAt} retrying={watchRetrying} issue={watchStartIssue} onRetry={()=>{void retryWatch()}} onStartPhoneOnly={!running&&!done&&!watchStarting&&!currentSyncedWorkout?startPhoneOnly:undefined}/>}
   {Platform.OS==='ios'&&watchCanLaunchMirroredWorkout(watchConnection)&&!watchStartIssue&&!running&&!done&&!watchStarting&&!currentSyncedWorkout&&
    <TouchableOpacity accessibilityRole="button" onPress={startPhoneOnly} style={styles.musicSettings}>
     <Text style={styles.musicText}>Start on iPhone only</Text>
    </TouchableOpacity>}
   <Text style={styles.clock}>{Math.floor(seconds/3600).toString().padStart(2,'0')}:{Math.floor(seconds%3600/60).toString().padStart(2,'0')}:{(seconds%60).toString().padStart(2,'0')}</Text>
   <View style={styles.metrics}>
    <View style={styles.metric}><Text style={styles.metricLabel}>{selectedDistance.label==='Apple Watch'?'Watch Miles':selectedDistance.label==='iPhone GPS'?'GPS Miles':selectedDistance.label==='Apple Health'?'Health Miles':'Miles'}</Text><Text style={styles.metricValue}>{selectedDistance.miles===null?'—':selectedDistance.miles.toFixed(2)}</Text></View>
    <View style={styles.metric}><Text style={styles.metricLabel}>Steps</Text><Text style={styles.metricValue}>{watchSnapshot?.steps??phoneSteps??results?.steps??'—'}</Text></View>
    <View style={styles.metric}><Text style={styles.metricLabel}>Avg pace</Text><Text style={styles.metricValue}>{selectedDistance.miles!==null&&selectedDistance.miles>=0.1&&seconds>=120?((seconds/60)/selectedDistance.miles).toFixed(1):'—'}</Text><Text style={styles.metricLabel}>{selectedDistance.miles!==null&&selectedDistance.miles>=0.1&&seconds>=120?'min/mi':'Calculating…'}</Text></View>
   </View>
   {/* Callback refs are only read when the user presses these buttons. */}
   {/* eslint-disable-next-line react-hooks/refs */}
   {btn(watchStarting?'Waiting for Watch…':running?'Tracking…':seconds?'Resume':'Start Tracking',()=>{void gpsStart()},running||watchStarting||done||gpsBusy||!draftReady||(watchStartBlocked&&!confirmedWatchResume))}
   {watchStarting&&<Text accessibilityRole="status" style={styles.note}>{watchStartIssue||'Waiting for SoulwalkWatch to confirm this session is active. Do not tap Start again.'}</Text>}
   {/* eslint-disable-next-line react-hooks/refs */}
   {btn('Pause',()=>{void gpsPause()},!running)}
   {/* eslint-disable-next-line react-hooks/refs */}
   {btn('Finish',()=>{void gpsFinish()},done||(!running&&seconds===0))}
   {/* eslint-disable-next-line react-hooks/refs */}
   {btn('Reset',()=>Alert.alert('Discard activity?','This clears the activity.',[{text:'Cancel'},{text:'Discard',style:'destructive',onPress:()=>{void gpsReset()}}]),saving||running||(!seconds&&!done))}
   {(running||seconds>0||done)&&<>
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>{void read(true)}} style={[styles.button,busy&&{opacity:.35}]}>
     <Text style={styles.buttonText}>{busy?'Reading…':'Read '+activityHealthSource}</Text>
    </TouchableOpacity>
    <SoulWalkActivityStats details={details} liveBpm={running?watchSnapshot?.heartRate:null} vo2Max={health?.vo2Max}
      healthSource={activityHealthSource} outdoors={!indoor} maxBpm={maxBpm} onMaxBpmChange={changeZoneMax}/>
   </>}
   {Platform.OS==='ios'&&<Text style={styles.note}>{pedometerStatus}</Text>}
   <Modal visible={authOpen} animationType="slide" onRequestClose={()=>setAuthOpen(false)}><MemberScreen emailSignedIn={authEmail} onBack={()=>{setAuthOpen(false);void loadRecent()}}/></Modal>
   {done&&<View style={styles.summaryCard}>
     <Text style={styles.summaryHeading}>{kind} Complete</Text>
     <Text style={styles.summaryNote}>Review your workout before saving to Soulanova.</Text>
     <View style={styles.summaryGrid}>
       <View style={styles.summaryTile}><Text style={styles.summaryKey}>TIME</Text><Text style={styles.summaryNumber}>{Math.floor(seconds/60)}m {seconds%60}s</Text></View>
       <View style={styles.summaryTile}><Text style={styles.summaryKey}>DISTANCE · {selectedDistance.label.toUpperCase()}</Text><Text style={styles.summaryNumber}>{selectedDistance.miles===null?'—':selectedDistance.miles.toFixed(2)+' mi'}</Text></View>
       <View style={styles.summaryTile}><Text style={styles.summaryKey}>STEPS</Text><Text style={styles.summaryNumber}>{manualSteps.trim()||(phoneSteps??results?.steps??'—')}</Text></View>
       <View style={styles.summaryTile}><Text style={styles.summaryKey}>AVG PACE</Text><Text style={styles.summaryNumber}>{selectedDistance.miles!==null&&selectedDistance.miles>=0.1&&seconds>=120?((seconds/60)/selectedDistance.miles).toFixed(1)+' min/mi':'—'}</Text></View>
     </View>
     <Text style={styles.note}>Steps from iPhone motion or Apple Health when available. GPS distance may differ from Apple Health.</Text>
     {indoor&&<TextInput accessibilityLabel="Treadmill distance in miles" keyboardType="decimal-pad" placeholder="Treadmill distance (mi)" value={treadmillMiles} onChangeText={setTreadmillMiles}
      editable={!saving&&!saved&&!rowLocked} style={styles.stepsInput}/>}
     <TextInput accessibilityLabel="Optional manual steps" keyboardType="number-pad" placeholder="Correct steps (optional)" value={manualSteps} onChangeText={setManualSteps} editable={!saving&&!saved&&!rowLocked} style={styles.stepsInput}/>
     {/* eslint-disable-next-line react-hooks/refs -- save refs are accessed only from the forwarded press callback. */}
     {btn(saved?'Activity Saved':saving?'Saving…':'Save Activity',()=>{void saveFreestyle()},saved||saving||busy)}
     {!saved&&btn('Sign in / change account without losing walk',()=>setAuthOpen(true),saving)}
     {saved&&<View style={styles.savedConfirmation}>
       <Text style={styles.savedTitle}>✓ Saved to your Soulanova history</Text>
       <Text style={styles.savedDetails}>{kind} · {Math.floor(seconds/60)}m {seconds%60}s · {selectedDistance.miles===null?'Distance unavailable':selectedDistance.miles.toFixed(2)+' mi ('+selectedDistance.label+')'} · {manualSteps.trim()||(phoneSteps??results?.steps??'—')} steps</Text>
     </View>}
     {!!saveMessage&&!saved&&<Text style={styles.note}>{saveMessage}</Text>}
   </View>}
   <Text style={styles.label}>Your Recent Freestyle Activities</Text>
   {recent.map(item=><View key={item.id}>
    <TouchableOpacity accessibilityRole="button" onPress={()=>void loadWorkoutDetails(item.id)} style={styles.historyRow}>
     <Text style={styles.historyText}>{new Date(item.completed_at??item.created_at).toLocaleDateString()} · {item.environment==='indoor'?'Indoor Run':item.activity_type==='run'?'Outdoor Run':'Outdoor Walk'} · {Math.round(item.duration_seconds/60)} min · {item.distance_miles??'—'} mi</Text>
    </TouchableOpacity>
    {historyDetails?.id===item.id&&<SoulWalkActivityStats details={historyDetails.details} outdoors={item.environment!=='indoor'}/>}
   </View>)}
   {/* eslint-disable-next-line react-hooks/refs -- refs are read only when the Refresh button is pressed. */}
   {btn(refreshBusy?'Refreshing…':'Refresh Activities',()=>{void loadRecent()},refreshBusy)}
   {!!historyError&&<Text accessibilityRole="alert" style={styles.note}>{historyError}</Text>}
   <Text style={styles.note}>{message}</Text>
   <Text style={styles.note}>Phone sensor steps update while the app is open and can catch up when reopened on iPhone. They do not include watch-only steps.</Text>
  </View>
  <SoulSafe />
 </ScrollView>;
}
const styles=StyleSheet.create(premiumStyles({musicSettings:{backgroundColor:'#EAF4F0',borderRadius:12,padding:13,marginTop:10,gap:8},musicToggle:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},musicHint:{color:'#5A746D',fontSize:13,lineHeight:18},choiceText:{color:'#173238',fontSize:17,fontWeight:'800'},historyRow:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:'#DCE8E2'},historyText:{color:'#173238',fontSize:14},savedConfirmation:{backgroundColor:'#DCEFE5',borderRadius:12,padding:14,marginTop:12},savedTitle:{fontSize:16,fontWeight:'800',color:'#086B63'},savedDetails:{fontSize:14,color:'#173238',marginTop:8},summaryCard:{marginTop:22,backgroundColor:'#F1F7F4',borderRadius:18,padding:16},summaryHeading:{fontSize:24,fontWeight:'800',color:'#173238',textAlign:'center'},summaryNote:{color:'#637E73',textAlign:'center',marginTop:5,marginBottom:12},summaryGrid:{flexDirection:'row',flexWrap:'wrap',gap:9},summaryTile:{width:'48%',backgroundColor:'white',padding:13,borderRadius:12},summaryKey:{fontSize:11,fontWeight:'800',color:'#6D817A'},summaryNumber:{color:'#086B63',fontSize:19,fontWeight:'800',marginTop:5},stepsInput:{backgroundColor:'#F7FAF8',borderColor:'#DCE8E2',borderWidth:1,borderRadius:12,padding:14,fontSize:16,marginVertical:12},metrics:{flexDirection:'row',gap:7,marginBottom:16},metric:{flex:1,backgroundColor:'#EAF4F0',borderRadius:12,padding:9,alignItems:'center'},metricLabel:{fontSize:11,color:'#6D817A',fontWeight:'700'},metricValue:{color:teal,fontSize:22,fontWeight:'800'},page:{flex:1,backgroundColor:'#F7F8F5'},content:{padding:22,paddingTop:76,paddingBottom:48},back:{fontSize:16,color:teal,fontWeight:'700',marginBottom:22},title:{fontSize:35,fontWeight:'800',color:'#173238'},sub:{color:'#6C827A',fontSize:16,marginTop:8,marginBottom:18},card:{backgroundColor:'white',padding:20,borderRadius:20,borderWidth:1,borderColor:'#DBE9E2'},row:{flexDirection:'row',gap:12},musicButton:{flex:1,alignItems:'center',justifyContent:'center',paddingVertical:15,borderRadius:12,backgroundColor:'#E5F1EC'},musicText:{color:teal,fontWeight:'800',fontSize:15},choice:{flex:1,padding:15,borderRadius:14,borderColor:'#DCE8E2',borderWidth:1,alignItems:'center'},label:{marginTop:26,textAlign:'center',fontSize:19,color:'#173238',fontWeight:'700'},clock:{textAlign:'center',fontSize:46,fontWeight:'800',color:teal,marginVertical:20},value:{fontSize:19,fontWeight:'700',color:'#173238',textAlign:'center',marginTop:8},button:{backgroundColor:teal,borderRadius:12,padding:16,alignItems:'center',marginBottom:10},buttonText:{color:'white',fontWeight:'800',fontSize:17},note:{fontSize:14,lineHeight:21,color:'#72847C',marginTop:14}},{"title":"title","sub":"body","back":"backLink","card":"surface","button":"primary","buttonText":"primaryText","note":"caption","stepsInput":"input","summaryCard":"softSurface"}));
