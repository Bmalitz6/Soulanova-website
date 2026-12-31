import { premiumStyles } from './design/styles';
import {Ionicons} from '@expo/vector-icons';
import {PremiumHeader,PremiumHero,PremiumIconBadge,PREMIUM} from './PremiumUI';
import { guidedLocation } from './ownedLocation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import * as HealthKit from '@appeeky/expo-healthkit';
import FreeWalkScreen from './FreeWalkScreen';
import WatchWorkoutHistory from './WatchWorkoutHistoryPanel';
import WatchConnectionPanel from './WatchConnectionPanel';
import {HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE,SOULWALK_NO_WATCH_GUIDANCE} from './wearableGuidance';
import SoulSafe from './SoulSafe';
import {briskMinutes as brisk, coachingMilestones, outdoorEffortGuidance, phaseAt, treadmillLevels, totalWalkSeconds, type TreadmillLevel, type WalkPhase} from './soulwalkTraining';
import {createSoulWalkSessionId, insertSoulWalkOnce, isIsolatedSoulWalkTestWritesEnabled, saveSoulWalkThenRefresh, soulWalkSaveErrorMessage} from './soulwalkPersistence';
import * as Location from 'expo-location';
import {GUIDED_GPS_TASK,beginGuidedGps,readGuidedGps,stopGuidedGps as stopGuidedTrack,clearGuidedGps,flushGuidedGps} from './freestyleGps';
import {endBackgroundShare} from './soulsafeBackground';
import { scheduleAchievementNotification } from './notificationReminders';
import {readWatchConnection,retryWatchConnection,sendWatchWorkoutCommand,subscribeWatchWorkout,type WatchEvent} from './watchWorkoutBridge';
import {acquireWatchStart,isLiveWatchWorkout,watchCanStartFromPhone,watchConnectionPhase,watchStartShouldBeBlocked,type WatchConnectionStatus,type WatchWorkoutSnapshot} from './watchWorkoutSyncCore';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { Session } from '@supabase/supabase-js';
import { Alert, AppState, ScrollView, StyleSheet, Text, TouchableOpacity, View, StatusBar, Platform, TextInput, Switch } from 'react-native';

const teal='#086B63', dark='#173238';
function WalkNavTile({icon,title,subtitle,onPress,disabled=false}:{icon:React.ComponentProps<typeof Ionicons>['name'];title:string;subtitle:string;onPress:()=>void;disabled?:boolean}){return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${title}. ${subtitle}`} accessibilityState={{disabled}} disabled={disabled} activeOpacity={0.84} onPress={onPress} style={styles.navTile}><PremiumIconBadge icon={icon}/><View style={{flex:1}}><Text style={styles.navTitle}>{title}</Text><Text style={styles.navSubtitle}>{subtitle}</Text></View><View style={styles.navArrow}><Ionicons name="arrow-forward" size={18} color={PREMIUM.paper}/></View></TouchableOpacity>}
const accountWritesEnabled=false;
const isolatedTestWritesEnabled=isIsolatedSoulWalkTestWritesEnabled({
  development:__DEV__,
  enabled:process.env.EXPO_PUBLIC_SOULWALK_TEST_WRITES,
  supabaseUrl:process.env.EXPO_PUBLIC_SUPABASE_URL,
  expectedTestProjectRef:process.env.EXPO_PUBLIC_SOULWALK_TEST_PROJECT_REF,
});
const canSaveSoulWalk=accountWritesEnabled||isolatedTestWritesEnabled;
const clock=(seconds:number)=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
const phaseLabels:Record<WalkPhase,string>={warmup:'Easy warm-up',steady:'Steady walk',brisk:'Brisk walk',cooldown:'Cool-down'};
const rangeText=(range:readonly number[])=>range[0]===range[1]?String(range[0]):`${range[0]}–${range[1]}`;
const gpsDistanceMeters=(a:Location.LocationObject,b:Location.LocationObject)=>{
  const rad=(n:number)=>n*Math.PI/180,lat1=rad(a.coords.latitude),lat2=rad(b.coords.latitude),dlat=lat2-lat1,dlon=rad(b.coords.longitude-a.coords.longitude);
  const h=Math.min(1,Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2);
  return 12742000*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
};
const treadmillRecommendation=(level:TreadmillLevel,phase:WalkPhase)=>{
  const item=treadmillLevels[level].phases[phase];
  return `${rangeText(item.speed)} mph · ${rangeText(item.incline)}% incline`;
};
const outdoorEffort=(level:TreadmillLevel,phase:WalkPhase)=>outdoorEffortGuidance[level][phase];

export default function SoulWalkScreen({onBack,onOpenChallenges}:{onBack:()=>void;onOpenChallenges:()=>void}) {
  const [showFree,setShowFree]=useState(false);
  const [section,setSection]=useState<'home'|'guided'|'history'|'safety'>('home');
  const [watchConnection,setWatchConnection]=useState<WatchConnectionStatus>({supported:false,activated:false,paired:false,appInstalled:false,reachable:false});
  const [watchConnectionUpdatedAt,setWatchConnectionUpdatedAt]=useState(0);
  const [watchRetrying,setWatchRetrying]=useState(false);
  const [watchStartIssue,setWatchStartIssue]=useState('');
  const [watchSnapshot,setWatchSnapshot]=useState<WatchWorkoutSnapshot|null>(null);
  const watchStartPending=useRef(false);
  const [week,setWeek]=useState(0);
  useEffect(()=>{let live=true;const refresh=()=>{void readWatchConnection().then(value=>{if(live){setWatchConnection(value);setWatchConnectionUpdatedAt(Date.now());if(watchCanStartFromPhone(value))setWatchStartIssue('')}}).catch(()=>{})};refresh();const unsubscribe=subscribeWatchWorkout((event:WatchEvent)=>{if(!live)return;if(event.type==='connection'){setWatchConnection(event.connection);setWatchConnectionUpdatedAt(Date.now());if(watchCanStartFromPhone(event.connection))setWatchStartIssue('')}else setWatchSnapshot(event.snapshot)});const appState=AppState.addEventListener('change',state=>{if(state==='active')refresh()});const timer=setInterval(()=>{if(AppState.currentState==='active')refresh()},5000);return()=>{live=false;clearInterval(timer);appState.remove();unsubscribe()}},[]);
  const [walkMode,setWalkMode]=useState<'outdoor'|'treadmill'>('outdoor');
  const [trainingLevel,setTrainingLevel]=useState<TreadmillLevel>('beginner');
  const [outdoorMiles,setOutdoorMiles]=useState(0);
  const [treadmillDistanceText,setTreadmillDistanceText]=useState('');
  const [treadmillSpeedText,setTreadmillSpeedText]=useState('');
  const [treadmillInclineText,setTreadmillInclineText]=useState('');
  const [manualSpeedText,setManualSpeedText]=useState('');
  const [manualInclineText,setManualInclineText]=useState('');
  const [guidedGps,setGuidedGps]=useState(false);
  const [gpsBusyForUI,setGpsBusyForUI]=useState(false);
  const [guidedGpsCaptured,setGuidedGpsCaptured]=useState(false);
  const [outdoorGpsEnabled,setOutdoorGpsEnabled]=useState(true);
  const [guidedGpsMessage,setGuidedGpsMessage]=useState('Outdoor GPS is on. Location permission is requested only when you start an Outdoor Walk.');
  const gpsBusy=useRef(false),gpsGeneration=useRef(0),gpsDesired=useRef(false),gpsBackgroundPrompted=useRef(false),gpsLifecycle=useRef(Promise.resolve());
  const runningRef=useRef(false),walkModeRef=useRef<'outdoor'|'treadmill'>('outdoor');
  const manualGpsOptOut=useRef(false),gpsAccumulatedMiles=useRef(0),foregroundWatch=useRef<Location.LocationSubscription|null>(null),foregroundLast=useRef<Location.LocationObject|null>(null),foregroundMeters=useRef(0);
  const queueGps=useCallback((job:()=>Promise<void>)=>{
    const next=gpsLifecycle.current.then(job,job);gpsLifecycle.current=next.catch(()=>{});return next;
  },[]);
  const stopGuidedGps=useCallback((keepDistance=false)=>queueGps(async()=>{
    gpsGeneration.current++;
    try{
      foregroundWatch.current?.remove();foregroundWatch.current=null;foregroundLast.current=null;
      if(keepDistance&&foregroundMeters.current){gpsAccumulatedMiles.current+=foregroundMeters.current/1609.344;setOutdoorMiles(gpsAccumulatedMiles.current)}
      foregroundMeters.current=0;
      await flushGuidedGps();
      await stopGuidedTrack();
      if(await guidedLocation.hasStartedLocationUpdatesAsync(GUIDED_GPS_TASK))await guidedLocation.stopLocationUpdatesAsync(GUIDED_GPS_TASK);
      await flushGuidedGps();
      const track=await readGuidedGps();
      if(keepDistance&&Number.isFinite(track.meters)){gpsAccumulatedMiles.current+=track.meters/1609.344;setOutdoorMiles(gpsAccumulatedMiles.current)}
      await clearGuidedGps();
    }catch(e){setGuidedGpsMessage('Could not stop this walk’s GPS cleanly: '+(e instanceof Error?e.message:String(e)))}
    setGuidedGps(false);
  }),[queueGps]);
  const startGuidedGps=useCallback((requestPermissions=true)=>queueGps(async()=>{
    if(gpsBusy.current||!gpsDesired.current||!runningRef.current||walkModeRef.current!=='outdoor')return;
    if(foregroundWatch.current)return;
    gpsBusy.current=true;setGpsBusyForUI(true);const generation=++gpsGeneration.current;
    const stillWanted=()=>generation===gpsGeneration.current&&gpsDesired.current&&runningRef.current&&walkModeRef.current==='outdoor';
    try{
      let foreground=await Location.getForegroundPermissionsAsync();
      if(foreground.status!=='granted'&&requestPermissions)foreground=await Location.requestForegroundPermissionsAsync();
      if(foreground.status!=='granted'){
        await flushGuidedGps();await stopGuidedTrack();
        if(await guidedLocation.hasStartedLocationUpdatesAsync(GUIDED_GPS_TASK))await guidedLocation.stopLocationUpdatesAsync(GUIDED_GPS_TASK);
        await flushGuidedGps();
        if(generation===gpsGeneration.current){const track=await readGuidedGps();gpsAccumulatedMiles.current+=track.meters/1609.344;setOutdoorMiles(gpsAccumulatedMiles.current);await clearGuidedGps();setGuidedGps(false);setGuidedGpsMessage('Location permission was not granted. Your walk timer is running without GPS; you can allow location in Settings and resume.');}
        return;
      }
      if(!stillWanted())return;
      // Background permission is requested only after Start Walk. It improves
      // lifecycle continuity but is never required to run the timer.
      let background=await Location.getBackgroundPermissionsAsync();
      if(background.status!=='granted'&&requestPermissions&&!gpsBackgroundPrompted.current){
        gpsBackgroundPrompted.current=true;
        try{background=await Location.requestBackgroundPermissionsAsync()}catch{/* foreground-only remains supported */}
      }
      if(!stillWanted())return;
      if(await guidedLocation.hasStartedLocationUpdatesAsync(GUIDED_GPS_TASK)){
        setGuidedGps(true);setGuidedGpsCaptured(true);
        setGuidedGpsMessage(background.status==='granted'?'Outdoor GPS is active. Your timer continues if you switch apps.':'Outdoor GPS is active while the app is open. Background location was not allowed; your timer continues either way.');
        return;
      }
      if(background.status==='granted'){
        await beginGuidedGps();
        if(!stillWanted()){await stopGuidedTrack();await clearGuidedGps();return}
        await guidedLocation.startLocationUpdatesAsync(GUIDED_GPS_TASK,{accuracy:Location.Accuracy.High,distanceInterval:5,showsBackgroundLocationIndicator:true,pausesUpdatesAutomatically:false,foregroundService:{notificationTitle:'Soulanova Guided SoulWalk',notificationBody:'Recording GPS during your outdoor walk'}});
      }else{
        foregroundLast.current=null;foregroundMeters.current=0;
        const subscription=await guidedLocation.watchPositionAsync({accuracy:Location.Accuracy.High,distanceInterval:5,timeInterval:2000},location=>{
          if(!gpsDesired.current||!runningRef.current||walkModeRef.current!=='outdoor')return;
          const previous=foregroundLast.current,accuracy=location.coords.accuracy;
          if(accuracy!==null&&accuracy<=65&&previous){const meters=gpsDistanceMeters(previous,location),seconds=(location.timestamp-previous.timestamp)/1000,speed=meters/seconds;if(meters>.8&&seconds>0&&speed<=9)foregroundMeters.current+=meters;}
          if(accuracy===null||accuracy<=65)foregroundLast.current=location;
          setOutdoorMiles(gpsAccumulatedMiles.current+foregroundMeters.current/1609.344);
        });
        if(!stillWanted()){subscription.remove();return}
        foregroundWatch.current=subscription;
      }
      if(!stillWanted()){
        foregroundWatch.current?.remove();foregroundWatch.current=null;
        if(await guidedLocation.hasStartedLocationUpdatesAsync(GUIDED_GPS_TASK))await guidedLocation.stopLocationUpdatesAsync(GUIDED_GPS_TASK);
        await stopGuidedTrack();await clearGuidedGps();return;
      }
      setGuidedGps(true);
      setGuidedGpsCaptured(true);
      setGuidedGpsMessage(background.status==='granted'?'Outdoor GPS is active. Your timer continues if you switch apps.':'Outdoor GPS is active while the app is open. Background access was not allowed; your timer continues either way.');
    }catch(e){if(generation===gpsGeneration.current){setGuidedGps(false);setGuidedGpsMessage('GPS unavailable for this walk: '+(e instanceof Error?e.message:String(e))+' The timer continues without GPS.')}}
    finally{if(generation===gpsGeneration.current){gpsBusy.current=false;setGpsBusyForUI(false)}}
  }),[queueGps]);
  const stopGuidedShare=async()=>{
    try{await endBackgroundShare()}catch(e){Alert.alert('SoulSafe sharing may still be active','Please open SoulSafe and tap Stop Live Sharing. '+(e instanceof Error?e.message:String(e)))}
  };
  const [coaching,setCoaching]=useState(true);
  const player=useAudioPlayer(null);
  const played=useRef(new Set<string>());
  const previousElapsed=useRef(0);
  const coachingRef=useRef(true);
  useEffect(()=>{coachingRef.current=coaching;if(!coaching)player.pause();},[coaching,player]);
  useEffect(()=>{void setAudioModeAsync({playsInSilentMode:true,interruptionMode:'mixWithOthers'});return ()=>player.pause();},[player]);
  const playCue=useCallback((key:'start'|'brisk'|'halfway'|'cooldown'|'finish')=>{
    if(!coachingRef.current||played.current.has(key))return;
    played.current.add(key);
    const files={
      start:require('./assets/audio/start.mp3'),
      brisk:require('./assets/audio/brisk.mp3'),
      halfway:require('./assets/audio/halfway.mp3'),
      cooldown:require('./assets/audio/cooldown.mp3'),
      finish:require('./assets/audio/finish.mp3'),
    };
    player.pause();
    player.replace(files[key]);
    player.play();
  },[player]);
  const clearCues=()=>{played.current.clear();previousElapsed.current=0;player.pause();};
  const [account,setAccount]=useState<Session|null>(null);
  const accountIdRef=useRef<string|null>(null),historyRequestRef=useRef(0);
  const [walks,setWalks]=useState<{id:string;week_number:number;duration_minutes:number;steps:number|null;distance_miles:number|null;created_at:string;walk_mode?:'outdoor'|'treadmill'|null;fitness_level?:TreadmillLevel|null;distance_source?:string|null;steps_source?:string|null;treadmill_speed_mph?:number|null;treadmill_incline_percent?:number|null}[]>([]);
  const [historyMessage,setHistoryMessage]=useState(supabase?'Loading walking history…':'Supabase connection unavailable.');
  const [historyBusy,setHistoryBusy]=useState(false);
  useEffect(()=>{
    if(!supabase)return;
    const applySession=(session:Session|null)=>{
      const nextId=session?.user.id??null;
      if(accountIdRef.current!==nextId){accountIdRef.current=nextId;historyRequestRef.current++;setWalks([]);setHistoryBusy(false);setHistoryMessage(nextId?'Loading walking history…':'Sign in from Member Account to see your walking history.');}
      setAccount(session);
    };
    supabase.auth.getSession().then(({data})=>applySession(data.session));
    const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>applySession(session));
    return ()=>listener.subscription.unsubscribe();
  },[]);
  const refreshHistory=useCallback(async()=>{
    const request=++historyRequestRef.current,expectedUserId=account?.user.id??null;
    if(!supabase||!expectedUserId){if(request===historyRequestRef.current){setWalks([]);setHistoryMessage('Sign in from Member Account to see your walking history.');}return false;}
    setHistoryBusy(true);
    try{
      const all:typeof walks=[];
      for(let offset=0;offset<20000;offset+=500){
        const firstPage=await supabase.from('soulwalk_sessions')
          .select('id,week_number,duration_minutes,steps,distance_miles,created_at,walk_mode,fitness_level,distance_source,steps_source,treadmill_speed_mph,treadmill_incline_percent')
          .eq('user_id',expectedUserId).order('created_at',{ascending:false})
          .range(offset,offset+499);
        let data=firstPage.data as typeof walks|null,error=firstPage.error;
        if(error&&['42703','PGRST204'].includes(error.code)){
          const legacy=await supabase.from('soulwalk_sessions').select('id,week_number,duration_minutes,steps,distance_miles,created_at')
            .eq('user_id',expectedUserId).order('created_at',{ascending:false}).range(offset,offset+499);
          data=legacy.data as typeof walks|null;error=legacy.error;
        }
        if(request!==historyRequestRef.current||accountIdRef.current!==expectedUserId)return false;
        if(error)throw error;
        all.push(...(data??[]));
        if((data??[]).length<500)break;
      }
      if(request!==historyRequestRef.current||accountIdRef.current!==expectedUserId)return false;
      setWalks(all);
      setHistoryMessage(all.length===20000?'Showing the latest 20,000 walks.':all.length?'Your recent saved walks':'No walks saved yet.');
      return true;
    }catch(e){if(request===historyRequestRef.current&&accountIdRef.current===expectedUserId){setWalks([]);setHistoryMessage('Could not load walking history: '+(e instanceof Error?e.message:String(e)));}return false;}
    finally{if(request===historyRequestRef.current)setHistoryBusy(false);}
  },[account?.user.id]);
  useEffect(()=>{void Promise.resolve().then(refreshHistory);},[refreshHistory]);
  const [healthBusy,setHealthBusy]=useState(false);
  const [healthMessage,setHealthMessage]=useState('Loading today’s activity from Apple Health…');
  const [todayHealth,setTodayHealth]=useState<{steps:number|null;miles:number|null}|null>(null);
  const healthReadLock=useRef(false);
  const connectHealth=useCallback(async()=>{
    if(healthReadLock.current)return;
    healthReadLock.current=true;
    setHealthBusy(true);
    try{
      if(!HealthKit.isAvailable()){
        setTodayHealth(null);
        setHealthMessage(Platform.OS==='ios'?'Apple Health is unavailable on this device.':'Health Connect is unavailable on this device.');
        return;
      }
      await HealthKit.requestAuthorization({toRead:[
        HealthKit.QuantityType.stepCount,
        HealthKit.QuantityType.distanceWalkingRunning
      ],toShare:[]});
      const from=new Date();from.setHours(0,0,0,0);
      const to=new Date();
      const [st,di]=await Promise.allSettled([
        HealthKit.queryStatistics({type:HealthKit.QuantityType.stepCount,unit:HealthKit.Unit.count,from,to,options:HealthKit.StatisticsOption.cumulativeSum}),
        HealthKit.queryStatistics({type:HealthKit.QuantityType.distanceWalkingRunning,unit:HealthKit.Unit.meter,from,to,options:HealthKit.StatisticsOption.cumulativeSum})
      ]);
      const stepSum=st.status==='fulfilled'?st.value.sum:undefined;
      const distanceSum=di.status==='fulfilled'?di.value.sum:undefined;
      const steps=typeof stepSum==='number'&&Number.isFinite(stepSum)?Math.round(stepSum):null;
      const miles=typeof distanceSum==='number'&&Number.isFinite(distanceSum)?distanceSum/1609.344:null;
      const provider=Platform.OS==='ios'?'Apple Health':'Health Connect';
      setTodayHealth({steps,miles});
      setHealthMessage(steps===null&&miles===null?`No activity readings for today. Check for today’s samples in ${provider} and review Soulanova’s read access.`:
        steps===null||miles===null?`Showing available activity. Check ${provider} for the missing reading.`:'Today’s activity totals.');
    }catch{
      setTodayHealth(null);
      setHealthMessage(Platform.OS==='ios'?'Check Soulanova’s read access in Apple Health, then try again.':'Check Soulanova’s read access in Health Connect, then try again.');
    }
    finally{healthReadLock.current=false;setHealthBusy(false);}
  },[]);
  const [workoutHealth,setWorkoutHealth]=useState<{steps:number|null;miles:number|null}|null>(null);
  const [workoutMessage,setWorkoutMessage]=useState('');
  const [workoutBusy,setWorkoutBusy]=useState(false);
  const workoutStarted=useRef<number|null>(null);
  const workoutEnded=useRef<number|null>(null);
  const readWorkoutHealth=async()=>{
    if(workoutBusy||!complete||!workoutStarted.current||!workoutEnded.current)return;
    setWorkoutBusy(true);setWorkoutMessage('');
    try{
      if(!HealthKit.isAvailable())throw Error('Health tracking is unavailable on this device.');
      await HealthKit.requestAuthorization({toRead:[HealthKit.QuantityType.stepCount,HealthKit.QuantityType.distanceWalkingRunning],toShare:[]});
      const from=new Date(workoutStarted.current),to=new Date(workoutEnded.current);
      const [st,di]=await Promise.all([
        HealthKit.queryStatistics({type:HealthKit.QuantityType.stepCount,unit:HealthKit.Unit.count,from,to,options:HealthKit.StatisticsOption.cumulativeSum}),
        HealthKit.queryStatistics({type:HealthKit.QuantityType.distanceWalkingRunning,unit:HealthKit.Unit.meter,from,to,options:HealthKit.StatisticsOption.cumulativeSum})
      ]);
      const steps=typeof st.sum==='number'&&Number.isFinite(st.sum)?Math.round(st.sum):null;
      const miles=typeof di.sum==='number'&&Number.isFinite(di.sum)?di.sum/1609.344:null;
      if(steps===null&&miles===null){setWorkoutMessage('No workout data available yet. Try Refresh after your watch syncs, or enter steps manually.');return;}
      setWorkoutHealth({steps,miles});
      setWorkoutMessage('Workout interval activity loaded. Review it before saving; activity during pauses may also be included.');
    }catch(e){setWorkoutMessage('Could not read workout activity: '+(e instanceof Error?e.message:String(e)));}
    finally{setWorkoutBusy(false);}
  };
  // Refresh today's totals when SoulWalk opens; the workout metrics remain separate.
  useEffect(()=>{void Promise.resolve().then(connectHealth);},[connectHealth]);
  const [stepsText,setStepsText]=useState('');
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  const saveLock=useRef(false);
  const walkSessionId=useRef<string|null>(null),walkSessionOwner=useRef<string|null>(null);
  const [saveMessage,setSaveMessage]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const [running,setRunning]=useState(false);
  useEffect(()=>{runningRef.current=running},[running]);
  useEffect(()=>{walkModeRef.current=walkMode},[walkMode]);
  useEffect(()=>{
    const subscription=AppState.addEventListener('change',state=>{
      // Background updates remain OS-managed when authorized. Reconcile on
      // foreground return without opening duplicate location subscriptions.
      if(state==='active'&&runningRef.current&&gpsDesired.current&&walkModeRef.current==='outdoor')void startGuidedGps(false);
      if(state!=='active'&&foregroundWatch.current){
        foregroundWatch.current.remove();foregroundWatch.current=null;foregroundLast.current=null;
        gpsAccumulatedMiles.current+=foregroundMeters.current/1609.344;foregroundMeters.current=0;setOutdoorMiles(gpsAccumulatedMiles.current);
      }
    });
    return()=>subscription.remove();
  },[startGuidedGps]);
  useEffect(()=>{
    // A timer is not persisted across app launches, so stop only this screen's
    // orphaned guided task at mount. Freestyle and SoulSafe use another task.
    void stopGuidedGps(false);
  },[stopGuidedGps]);
  const startedAt=useRef<number|null>(null);
  const duration=totalWalkSeconds(week);
  const complete=elapsed>=duration;
  useEffect(()=>{
    if(!running)return;
    const interval=setInterval(()=>{
      if(startedAt.current===null)return;
      const value=Math.min(duration,Math.floor((Date.now()-startedAt.current)/1000));
      setElapsed(value);
      if(value>=duration){if(Platform.OS==='ios'&&walkSessionId.current)void sendWatchWorkoutCommand('finish',walkSessionId.current,Date.now());workoutEnded.current=workoutEnded.current??Date.now();runningRef.current=false;gpsDesired.current=false;setRunning(false);void stopGuidedGps(true);void stopGuidedShare();}
    },500);
    return ()=>clearInterval(interval);
  },[running,duration,stopGuidedGps]);
  useEffect(()=>{
    if(elapsed<=previousElapsed.current){previousElapsed.current=elapsed;return;}
    const last=previousElapsed.current;
    previousElapsed.current=elapsed;
    const milestones=coachingMilestones(duration);
    const crossed=milestones.filter(m=>last<m.at&&elapsed>=m.at);
    if(crossed.length)playCue(crossed[crossed.length-1].cue);
  },[elapsed,duration,playCue]);
  const beginPhoneWalk=()=>{
    // eslint-disable-next-line react-hooks/purity -- This timestamp is captured by an explicit Start or fallback tap.
    startedAt.current=Date.now()-elapsed*1000;
    if(elapsed===0)playCue('start');
    runningRef.current=true;setRunning(true);
    gpsDesired.current=walkMode==='outdoor'&&outdoorGpsEnabled;
    if(gpsDesired.current){setGuidedGpsMessage('Requesting location access for this Outdoor Walk…');void startGuidedGps()}
  };
  const retryWatch=async()=>{
    if(watchRetrying)return;
    setWatchRetrying(true);setWatchStartIssue('');
    try{
      let latest=watchConnection;
      for(let attempt=0;attempt<6;attempt++){
        latest=attempt===0?await retryWatchConnection():await readWatchConnection();
        setWatchConnection(latest);
        setWatchConnectionUpdatedAt(Date.now());
        if(watchCanStartFromPhone(latest))break;
        if(attempt<5)await new Promise(resolve=>setTimeout(resolve,700));
      }
      if(!watchCanStartFromPhone(latest))setWatchStartIssue('SoulwalkWatch is still unavailable. Keep it open on the Watch and retry, or choose iPhone-only tracking.');
    }catch(e){setWatchStartIssue('Could not refresh the Watch connection: '+(e instanceof Error?e.message:String(e)))}
    finally{setWatchRetrying(false)}
  };
  const startPhoneOnly=()=>{setWatchStartIssue('iPhone-only tracking selected. No synced Apple Watch workout was started.');beginPhoneWalk()};
  const start=async()=>{
    if(!acquireWatchStart(watchStartPending))return;
    try{
    // The Watch owns the sole HealthKit workout. Require its foreground acknowledgement before starting the phone timer.
    if(elapsed===0){walkSessionId.current=createSoulWalkSessionId();walkSessionOwner.current=accountIdRef.current;
      // eslint-disable-next-line react-hooks/purity -- This is captured only when the user starts a walk.
      workoutStarted.current=Date.now();workoutEnded.current=null;setWorkoutHealth(null);setWorkoutMessage('');setOutdoorMiles(0);setTreadmillDistanceText('');setTreadmillSpeedText('');setTreadmillInclineText('');}
    const sessionId=walkSessionId.current;
    if(!sessionId){Alert.alert('Apple Watch unavailable','Reset this walk and try again.');return}
    if(Platform.OS==='ios'){
      // eslint-disable-next-line react-hooks/purity -- Sequence is created only inside the Start button handler.
      const result=await sendWatchWorkoutCommand(elapsed===0?'start':'resume',sessionId,Date.now());
      if(result.status!=='acknowledged'){
        const connection=await readWatchConnection().catch(()=>watchConnection);setWatchConnection(connection);
        // eslint-disable-next-line react-hooks/purity -- Failed command handling follows an explicit Start action.
        setWatchConnectionUpdatedAt(Date.now());
        setWatchStartIssue(result.reason||result.message||'The Watch did not acknowledge Start. Retry the connection before starting a synced workout.');return;
      }
      setWatchStartIssue('');
    }
    beginPhoneWalk();
    }catch(e){
      const connection=await readWatchConnection().catch(()=>watchConnection);setWatchConnection(connection);
      // eslint-disable-next-line react-hooks/purity -- Failed command handling follows an explicit Start action.
      setWatchConnectionUpdatedAt(Date.now());
      setWatchStartIssue('Could not confirm a synced Watch start: '+(e instanceof Error?e.message:String(e)));
    }finally{watchStartPending.current=false}
  };
  const pause=async()=>{
    if(Platform.OS==='ios'&&walkSessionId.current){
      const result=await sendWatchWorkoutCommand('pause',walkSessionId.current,Date.now());
      if(result.status==='queued')Alert.alert('Watch pause queued','The phone timer is paused, but the Watch has not confirmed its pause yet.');
      else if(result.status!=='acknowledged')Alert.alert('Watch pause not confirmed',result.reason||result.message||'The Watch may still be recording. Check SoulwalkWatch before continuing.');
    }
    if(startedAt.current!==null){
      const current=Math.min(duration,Math.floor((Date.now()-startedAt.current)/1000));
      setElapsed(current);
      if(current>=duration){workoutEnded.current=workoutEnded.current??Date.now();runningRef.current=false;gpsDesired.current=false;void stopGuidedGps(true);void stopGuidedShare();}
    }
    runningRef.current=false;gpsDesired.current=false;setRunning(false);
    if(walkMode==='outdoor')void stopGuidedGps(true);
    player.pause();
  };
  const reset=()=>{
    if(saving)return;
    setWatchStartIssue('');
    setSaved(false);setStepsText('');setSaveMessage('');
    walkSessionId.current=null;walkSessionOwner.current=null;
    setOutdoorMiles(0);setTreadmillDistanceText('');setTreadmillSpeedText('');setTreadmillInclineText('');setManualSpeedText('');setManualInclineText('');
    setWorkoutHealth(null);setWorkoutMessage('');workoutStarted.current=null;workoutEnded.current=null;
    runningRef.current=false;gpsDesired.current=false;setRunning(false);
    startedAt.current=null;
    setElapsed(0);
    clearCues();
    gpsAccumulatedMiles.current=0;void stopGuidedGps(false);
    manualGpsOptOut.current=false;gpsBackgroundPrompted.current=false;setOutdoorGpsEnabled(true);setGuidedGpsCaptured(false);
    void stopGuidedShare();
  };
  const controlWatchWorkout=async(action:'pause'|'resume'|'finish')=>{
    if(!watchSnapshot)return;
    const result=await sendWatchWorkoutCommand(action,watchSnapshot.sessionId,Date.now());
    if(result.status==='queued')Alert.alert('Apple Watch command queued','The iPhone and Watch are disconnected. Confirm the Watch changes state after they reconnect.');
    else if(result.status!=='acknowledged')Alert.alert('Apple Watch command not confirmed',result.reason||result.message||'Open SoulwalkWatch to control this workout.');
  };
  const choose=(i:number)=>{if(running||saving)return;reset();setWeek(i)};
  const chooseMode=(next:'outdoor'|'treadmill')=>{
    if(running||elapsed>0||complete||saving||next===walkMode)return;
    walkModeRef.current=next;gpsDesired.current=false;
    if(next==='treadmill'){void stopGuidedGps(false);setOutdoorGpsEnabled(false);setGuidedGpsMessage('Treadmill mode has GPS off. Outdoor GPS is not used for treadmill distance.')}
    else{setOutdoorGpsEnabled(!manualGpsOptOut.current);setGuidedGpsMessage(manualGpsOptOut.current?'Outdoor GPS is off for this session.':'Outdoor GPS is on. Location permission is requested only when you start an Outdoor Walk.')}
    setOutdoorMiles(0);gpsAccumulatedMiles.current=0;setWalkMode(next);
  };
  const setOutdoorGps=(enabled:boolean)=>{
    if(walkMode!=='outdoor'||running||elapsed>0||complete||saving)return;
    manualGpsOptOut.current=!enabled;gpsDesired.current=false;setOutdoorGpsEnabled(enabled);
    setGuidedGpsMessage(enabled?'Outdoor GPS is on. Location permission is requested only when you start an Outdoor Walk.':'Outdoor GPS is off for this walk. The timer will run without location.');
  };
  const chooseLevel=(next:TreadmillLevel)=>{if(!running&&!elapsed&&!complete&&!saving)setTrainingLevel(next)};
  const saveWalk=async()=>{
    if(!canSaveSoulWalk){setSaveMessage('Account saving is paused pending SoulWalk tracking release validation. Your entries stay on this device.');return;}
    if(!complete||saved||saveLock.current)return;
    if(!supabase){setSaveMessage('Supabase is not configured.');return;}
    const client=supabase;
    const currentUserId=accountIdRef.current;
    if(!currentUserId){setSaveMessage('Sign in to your Soulanova account before saving this walk.');return;}
    if(walkSessionOwner.current&&walkSessionOwner.current!==currentUserId){setSaveMessage('The signed-in account changed during this walk. Start a new walk while signed in to save it safely.');return;}
    const steps=stepsText.trim()===''?workoutHealth?.steps??null:Number(stepsText.trim());
    if(steps!==null&&(!Number.isInteger(steps)||steps<0||steps>150000)){
      setSaveMessage('Enter a valid step count from 0 to 150,000.');return;
    }
    const manualDistance=walkMode==='treadmill'&&treadmillDistanceText.trim()!==''?Number(treadmillDistanceText):null;
    const manualSpeed=walkMode==='treadmill'&&treadmillSpeedText.trim()!==''?Number(treadmillSpeedText):null;
    const manualIncline=walkMode==='treadmill'&&treadmillInclineText.trim()!==''?Number(treadmillInclineText):null;
    if(manualDistance!==null&&(!Number.isFinite(manualDistance)||manualDistance<0||manualDistance>100)){setSaveMessage('Enter a valid actual treadmill distance from 0 to 100 miles.');return;}
    if(manualSpeed!==null&&(!Number.isFinite(manualSpeed)||manualSpeed<0||manualSpeed>15)){setSaveMessage('Enter a valid actual treadmill speed from 0 to 15 mph.');return;}
    if(manualIncline!==null&&(!Number.isFinite(manualIncline)||manualIncline<0||manualIncline>20)){setSaveMessage('Enter a valid actual treadmill incline from 0 to 20%.');return;}
    const outdoorDistance=walkMode==='outdoor'&&outdoorGpsEnabled&&guidedGpsCaptured&&outdoorMiles>0?Number(outdoorMiles.toFixed(3)):null;
    const distance=walkMode==='treadmill'?manualDistance:outdoorDistance;
    const distanceSource=distance===null?null:walkMode==='treadmill'?'treadmill_manual':'outdoor_gps';
    const stepsSource=stepsText.trim()!==''?'manual':steps!==null?(Platform.OS==='ios'?'apple_health':'health_connect'):null;
    const sessionId=walkSessionId.current??(walkSessionId.current=createSoulWalkSessionId());
    walkSessionOwner.current=walkSessionOwner.current??currentUserId;
    saveLock.current=true;setSaving(true);setSaveMessage('');
    const row={id:sessionId,user_id:currentUserId,week_number:week+1,walk_mode:walkMode,fitness_level:trainingLevel,duration_minutes:Math.round(duration/60),distance_miles:distance,distance_source:distanceSource,steps,steps_source:stepsSource,treadmill_speed_mph:manualSpeed,treadmill_incline_percent:manualIncline,source:Platform.OS==='android'?'android':'ios'};
    try{
      await saveSoulWalkThenRefresh(
        ()=>insertSoulWalkOnce(row,currentUserId,{
          currentUser:async()=>{const {data,error}=await client.auth.getUser();if(error)throw error;return data.user?{id:data.user.id}:null;},
          insert:async(value,signal)=>{const {error}=await client.from('soulwalk_sessions').insert(value).abortSignal(signal);return {error};},
          findById:async(id,userId)=>{const {data,error}=await client.from('soulwalk_sessions').select('id,user_id').eq('id',id).eq('user_id',userId).maybeSingle();if(error)throw error;return data;},
        }),
        refreshHistory,
        {
          setSaving,
          onInserted:()=>{
            if(accountIdRef.current!==currentUserId){setWalks([]);setSaveMessage('The account changed while saving. Sign back into the original account to confirm this walk.');return false;}
            void scheduleAchievementNotification(currentUserId,`soulwalk:${sessionId}`,'SoulWalk complete','Nice work making time for a walk today.','walk').catch(()=>undefined);
            setSaved(true);setSaveMessage('Walk saved successfully.');return true;
          },
          onInsertFailed:error=>setSaveMessage(soulWalkSaveErrorMessage(error)),
          onHistoryRefreshFailed:()=>setSaveMessage('Walk saved, but history could not refresh. Use Refresh History to try again.'),
        }
      );
    }finally{saveLock.current=false;setSaving(false);}
  };
  const phaseStatus=phaseAt(week,elapsed);
  const phase=complete?'Completed':phaseStatus.current?phaseLabels[phaseStatus.current]:'Easy warm-up';
  const inWalk=running||(!complete&&elapsed>0);
  const watchStartBlocked=Platform.OS==='ios'&&watchStartShouldBeBlocked(watchConnectionPhase(watchConnection,{updatedAt:watchConnectionUpdatedAt}),!!watchStartIssue);
  const progressPercent=Math.min(100,elapsed/duration*100);
  const action=(label:string,fn:()=>void,disabled=false)=><TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={fn} style={[styles.button,disabled&&styles.disabled]}><Text style={styles.buttonText}>{label}</Text></TouchableOpacity>;
  const voiceControl=<View style={styles.voiceRow}><Text style={styles.voiceLabel}>Voice Guide</Text><Switch value={coaching} onValueChange={setCoaching} trackColor={{true:teal}} accessibilityLabel="Voice Guide"/></View>;
  if(showFree)return <FreeWalkScreen onBack={()=>setShowFree(false)}/>;
  return <ScrollView style={styles.page} contentContainerStyle={styles.container}>
    <PremiumHeader onBack={()=>{void pause();onBack()}} backLabel="Programs" />
    {section==='home'&&<PremiumHero source={require('./assets/premium/approved-reference/hero-photo-crops/soulwalk-approved-hero.png')} title="SoulWalk" eyebrow="MOVE WITH PURPOSE" subtitle="Choose a guided workout or move at your own pace." height={216}/>}
    {section!=='home'&&<><Text style={styles.title}>{section==='guided'?'Guided SoulWalk':section==='history'?'Walking History':'SoulSafe'}</Text><Text style={styles.subtitle}>Your walking journey, supported with care.</Text></>}
    {watchSnapshot&&isLiveWatchWorkout(watchSnapshot)&&<View style={styles.card}>
      <Text style={styles.todayTitle}>Apple Watch workout · {watchSnapshot.state}</Text>
      <Text style={styles.notice}>{watchSnapshot.seconds===null?'—':clock(watchSnapshot.seconds)} · {watchSnapshot.miles===null?'—':watchSnapshot.miles.toFixed(2)+' mi'} · {watchSnapshot.steps===null?'—':watchSnapshot.steps+' steps'} · {watchSnapshot.heartRate===null?'—':Math.round(watchSnapshot.heartRate)+' bpm'}</Text>
      {Platform.OS==='ios'&&<WatchConnectionPanel status={watchConnection} updatedAt={watchConnectionUpdatedAt} retrying={watchRetrying} issue={watchStartIssue} onRetry={()=>{void retryWatch()}}/>}
      <View style={styles.duringActions}>
        {watchSnapshot.state==='active'&&<TouchableOpacity accessibilityRole="button" onPress={()=>void controlWatchWorkout('pause')} style={styles.primaryWalkAction}><Text style={styles.primaryWalkActionText}>Pause Watch</Text></TouchableOpacity>}
        {watchSnapshot.state==='paused'&&<TouchableOpacity accessibilityRole="button" onPress={()=>void controlWatchWorkout('resume')} style={styles.primaryWalkAction}><Text style={styles.primaryWalkActionText}>Resume Watch</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" onPress={()=>Alert.alert('Finish Apple Watch walk?','This ends the Watch workout and saves its single HealthKit record.',[{text:'Cancel',style:'cancel'},{text:'Finish',style:'destructive',onPress:()=>{void controlWatchWorkout('finish')}}])} style={styles.resetWalkAction}><Text style={styles.resetWalkText}>Finish Watch Walk</Text></TouchableOpacity>
      </View>
      <Text style={styles.guidanceHint}>Watch owns this workout and its Apple Health save. Phone controls address the same session.</Text>
    </View>}
    {section==='home'&&<>
    <View style={styles.card}>
      <Text style={styles.todayTitle}>Today&apos;s Activity</Text>
      <Text style={styles.todaySource}>{Platform.OS==='ios'?'Apple Health':'Health Connect'} · Daily totals</Text>
      <View style={styles.todayRow}>
        <View style={styles.todayMetric}><Text style={styles.todayLabel}>STEPS</Text><Text style={styles.todayNumber}>{todayHealth?.steps==null?'—':todayHealth.steps.toLocaleString()}</Text></View>
        <View style={styles.todayMetric}><Text style={styles.todayLabel}>DISTANCE</Text><Text style={styles.todayNumber}>{todayHealth?.miles==null?'—':todayHealth.miles.toFixed(2)+' mi'}</Text></View>
      </View>
      <Text style={styles.notice}>{healthMessage}</Text>
      {/* eslint-disable-next-line react-hooks/refs -- the action helper forwards this callback to the native button. */}
      {action(healthBusy?'Refreshing…':'Refresh Today’s Activity',()=>{void connectHealth();},healthBusy)}
      <Text style={styles.notice}>Daily totals are separate from your guided and Freestyle workouts.</Text>
    </View>
      <WalkNavTile icon="walk-outline" title="Walk or Run" subtitle="Outdoor Walk, Outdoor Run or Indoor Run" onPress={()=>setShowFree(true)} disabled={running}/>
      <WalkNavTile icon="trophy-outline" title="Challenges" subtitle="Personal goals, competitions and team goals" onPress={onOpenChallenges} disabled={running}/>
      <WalkNavTile icon="headset-outline" title="Guided SoulWalk" subtitle={`12-week coached program · Week ${week+1}`} onPress={()=>setSection('guided')}/>
      <WalkNavTile icon="shield-checkmark-outline" title="SoulSafe" subtitle="Location sharing and emergency shortcut" onPress={()=>setSection('safety')}/>
      <WalkNavTile icon="stats-chart-outline" title="Walking History" subtitle="Your saved activities and progress" onPress={()=>setSection('history')}/>
      {running&&<Text style={styles.notice}>Guided walk in progress. Open Guided SoulWalk to pause or finish.</Text>}
    </>}
    {section!=='home'&&<TouchableOpacity accessibilityRole="button" onPress={()=>setSection('home')} style={styles.sectionBack}><Text style={styles.back}>‹ SoulWalk Home</Text></TouchableOpacity>}
    {section==='safety'&&<SoulSafe />}
    {section==='guided'&&<>
      {!inWalk&&!complete&&<View style={styles.walkPanel}>
        <Text style={styles.eyebrow}>12-WEEK GUIDED PROGRAM</Text>
        <Text style={styles.panelTitle}>Set up your walk</Text>
        <View style={styles.modeRow}>{(['outdoor','treadmill'] as const).map(item=><TouchableOpacity key={item} accessibilityRole="radio" accessibilityState={{checked:walkMode===item}} onPress={()=>chooseMode(item)} style={[styles.modeButton,walkMode===item&&styles.modeButtonSelected]}><Text style={[styles.modeButtonText,walkMode===item&&styles.modeButtonTextSelected]}>{item==='outdoor'?'Outdoor Walk':'Treadmill'}</Text></TouchableOpacity>)}</View>
        <View style={styles.levelPanel}>
          <Text style={styles.levelTitle}>Choose your level</Text><Text style={styles.levelHint}>{walkMode==='treadmill'?'Optional speed and incline ranges. Adjust the machine by hand.':'Effort cues for each phase, guided by how comfortable you feel.'}</Text>
          <View style={styles.levelRow}>{(Object.keys(treadmillLevels) as TreadmillLevel[]).map(item=><TouchableOpacity key={item} accessibilityRole="radio" accessibilityState={{checked:trainingLevel===item}} onPress={()=>chooseLevel(item)} style={[styles.levelButton,trainingLevel===item&&styles.levelButtonSelected]}><Text style={[styles.levelButtonText,trainingLevel===item&&styles.levelButtonTextSelected]}>{treadmillLevels[item].label}</Text><Text style={[styles.levelButtonHint,trainingLevel===item&&styles.levelButtonHintSelected]}>{item==='beginner'?'Gentle start':item==='intermediate'?'Steady build':'Confident pace'}</Text></TouchableOpacity>)}</View>
        </View>
        <View style={styles.durationCard}><View><Text style={styles.durationCaption}>WEEK {week+1} · SESSION</Text><Text style={styles.durationValue}>{Math.round(duration/60)} min</Text></View><Text style={styles.durationPhases}>5 min easy · {brisk[week]} min brisk · 5 min easy</Text></View>
        <Text style={styles.sectionHeading}>Choose your week</Text>
        <View style={styles.weeks}>{brisk.map((n,i)=><TouchableOpacity key={i} accessibilityRole="radio" accessibilityState={{checked:i===week}} accessibilityLabel={`Week ${i+1}, ${n+10} minutes`} onPress={()=>choose(i)} style={[styles.week,i===week&&styles.selected]}><Text style={[styles.weekText,i===week&&styles.weekTextSelected]}>Week {i+1}</Text><Text style={[styles.min,i===week&&styles.minSelected]}>{n+10} min</Text></TouchableOpacity>)}</View>
        {walkMode==='outdoor'&&<View style={styles.gpsPanel}><View style={styles.gpsCopy}><Text style={styles.gpsTitle}>Outdoor GPS</Text><Text style={styles.gpsHint}>{outdoorGpsEnabled?'On by default. Location is requested only when you press Start Walk.':'Off for this walk. Your timer works without location.'}</Text></View><Switch value={outdoorGpsEnabled} onValueChange={setOutdoorGps} disabled={gpsBusyForUI} trackColor={{true:teal}} accessibilityLabel="Outdoor GPS"/></View>}
        {Platform.OS==='ios'&&<WatchConnectionPanel status={watchConnection} updatedAt={watchConnectionUpdatedAt} retrying={watchRetrying} issue={watchStartIssue} onRetry={()=>{void retryWatch()}} onStartPhoneOnly={startPhoneOnly}/>}
        <Text style={styles.localOnlyNote}>{SOULWALK_NO_WATCH_GUIDANCE}</Text>
        <Text style={styles.localOnlyNote}>{HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE}</Text>
        {voiceControl}
        <TouchableOpacity accessibilityRole="button" disabled={watchStartBlocked} onPress={start} style={[styles.startWalkButton,watchStartBlocked&&{opacity:0.5}]}><Text style={styles.startWalkText}>Start Walk</Text></TouchableOpacity>
        <Text style={styles.localOnlyNote}>Workout saving is paused while account tracking is being validated.</Text>
      </View>}
      {!inWalk&&walkMode==='treadmill'&&!complete&&<View style={styles.guidancePanel}><Text style={styles.guidanceTitle}>Treadmill guidance · {treadmillLevels[trainingLevel].label}</Text><View style={styles.guidanceRow}>{(['warmup','brisk'] as WalkPhase[]).map(phaseName=><View key={phaseName} style={styles.guidanceMetric}><Text style={styles.guidanceLabel}>{phaseLabels[phaseName]}</Text><Text style={styles.guidanceValue}>{treadmillRecommendation(trainingLevel,phaseName)}</Text></View>)}</View><Text style={styles.guidanceHint}>Optional ranges. Adjust the machine by hand.</Text></View>}
      {!inWalk&&walkMode==='outdoor'&&!complete&&<View style={styles.guidancePanel}><Text style={styles.guidanceTitle}>Outdoor effort · {treadmillLevels[trainingLevel].label}</Text><View style={styles.guidanceRow}>{(['warmup','brisk'] as WalkPhase[]).map(phaseName=><View key={phaseName} style={styles.guidanceMetric}><Text style={styles.guidanceLabel}>{phaseLabels[phaseName]}</Text><Text style={styles.guidanceValue}>{outdoorEffort(trainingLevel,phaseName)}</Text></View>)}</View><Text style={styles.guidanceHint}>Comfort cues only. Ease off or pause whenever you need.</Text></View>}
      {inWalk&&<View style={styles.activePanel}>
        <View style={styles.activeHeading}><View><Text style={styles.eyebrow}>WEEK {week+1} · {walkMode==='treadmill'?'TREADMILL':'OUTDOOR'}</Text><Text style={styles.phase}>{phase}</Text></View><Text style={styles.activeDuration}>{Math.round(duration/60)} min</Text></View>
        <Text accessibilityLabel="Time remaining" style={styles.activeClock}>{clock(Math.max(0,duration-elapsed))}</Text>
        <View style={styles.track}><View style={[styles.fill,{width:progressPercent+'%'}]}/></View>
        <View style={styles.phaseLegend}><Text style={styles.phaseLegendText}>Warm-up · 5 min</Text><Text style={styles.phaseLegendText}>Steady + brisk · {brisk[week]} min</Text><Text style={styles.phaseLegendText}>Cool-down · 5 min</Text></View>
        <View style={styles.guidancePanel}><Text style={styles.guidanceTitle}>{walkMode==='treadmill'?'Optional treadmill guidance':'Outdoor effort guidance'} · {treadmillLevels[trainingLevel].label}</Text><View style={styles.guidanceRow}>
          <View style={styles.guidanceMetric}><Text style={styles.guidanceLabel}>Now · {phaseStatus.current?phaseLabels[phaseStatus.current]:'Complete'}</Text><Text style={styles.guidanceValue}>{phaseStatus.current?(walkMode==='treadmill'?treadmillRecommendation(trainingLevel,phaseStatus.current):outdoorEffort(trainingLevel,phaseStatus.current)):'—'}</Text></View>
          <View style={styles.guidanceMetric}><Text style={styles.guidanceLabel}>Next · {phaseStatus.next?phaseLabels[phaseStatus.next]:'Finish'}</Text><Text style={styles.guidanceValue}>{phaseStatus.next?(walkMode==='treadmill'?treadmillRecommendation(trainingLevel,phaseStatus.next):outdoorEffort(trainingLevel,phaseStatus.next)):'—'}</Text></View>
        </View><Text style={styles.guidanceHint}>{walkMode==='treadmill'?'Suggestions only, not a prescription. Adjust the machine by hand.':'Comfort cues only. Ease off or pause whenever you need.'}</Text>{walkMode==='treadmill'&&<><Text style={styles.sectionHeadingSmall}>Your manual machine settings</Text><View style={styles.inputRow}><TextInput accessibilityLabel="Manually set treadmill speed" keyboardType="decimal-pad" placeholder="Speed mph" value={manualSpeedText} onChangeText={setManualSpeedText} style={styles.metricInput}/><TextInput accessibilityLabel="Manually set treadmill incline" keyboardType="decimal-pad" placeholder="Incline %" value={manualInclineText} onChangeText={setManualInclineText} style={styles.metricInput}/></View></>}</View>
        {watchSnapshot&&<Text style={styles.gpsStatus}>{`Apple Watch · ${watchSnapshot.state} · ${watchSnapshot.heartRate===null?'—':Math.round(watchSnapshot.heartRate)+' bpm'} · ${watchSnapshot.miles===null?'—':watchSnapshot.miles.toFixed(2)+' mi'} · ${watchSnapshot.steps===null?'—':watchSnapshot.steps+' steps'}`}</Text>}
        {Platform.OS==='ios'&&<WatchConnectionPanel status={watchConnection} updatedAt={watchConnectionUpdatedAt} retrying={watchRetrying} issue={watchStartIssue} onRetry={()=>{void retryWatch()}} onStartPhoneOnly={watchStartIssue?startPhoneOnly:undefined}/>}
        {walkMode==='outdoor'&&<Text style={styles.gpsStatus}>{guidedGps?guidedGpsMessage:outdoorGpsEnabled?guidedGpsMessage:'Outdoor GPS is off for this session. The timer continues without location.'}</Text>}
        {voiceControl}
        <View style={styles.duringActions}><TouchableOpacity accessibilityRole="button" onPress={running?pause:start} style={styles.primaryWalkAction}><Text style={styles.primaryWalkActionText}>{running?'Pause Walk':'Resume Walk'}</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={()=>Alert.alert('Reset walk?','This discards the current unsaved timer.',[{text:'Cancel',style:'cancel'},{text:'Reset',style:'destructive',onPress:reset}])} style={styles.resetWalkAction}><Text style={styles.resetWalkText}>Reset</Text></TouchableOpacity></View>
        <Text style={styles.note}>5 min warm-up · {brisk[week]} min brisk · 5 min cool-down. Voice cue timing and recorded clips are unchanged.</Text>
      </View>}
      {complete&&<View style={styles.card}>
        <Text style={styles.eyebrow}>WEEK {week+1} · WALK COMPLETE</Text><Text style={styles.panelTitle}>Nice work</Text><Text style={styles.summaryDuration}>{Math.round(duration/60)} minutes</Text>
        <Text style={styles.notice}>{walkMode==='treadmill'?'Treadmill entries are actual values you provide and are separate from GPS.':'Outdoor distance is shown only when authorized GPS was enabled.'}</Text>
        {walkMode==='treadmill'?<View style={styles.summaryMetrics}><TextInput accessibilityLabel="Actual treadmill distance in miles" keyboardType="decimal-pad" placeholder="Actual distance · mi" value={treadmillDistanceText} onChangeText={setTreadmillDistanceText} style={styles.metricInput}/><TextInput accessibilityLabel="Actual treadmill average speed" keyboardType="decimal-pad" placeholder="Actual average speed · mph" value={treadmillSpeedText} onChangeText={setTreadmillSpeedText} style={styles.metricInput}/><TextInput accessibilityLabel="Actual treadmill average incline" keyboardType="decimal-pad" placeholder="Actual average incline · %" value={treadmillInclineText} onChangeText={setTreadmillInclineText} style={styles.metricInput}/></View>:<View style={styles.summaryMetric}><Text style={styles.summaryMetricLabel}>Outdoor GPS estimate</Text><Text style={styles.summaryMetricValue}>{guidedGpsCaptured?`${outdoorMiles.toFixed(2)} mi`:'—'}</Text></View>}
        <View style={styles.saveSection}>
          <Text style={styles.stat}>Apple Health workout interval</Text><Text style={styles.notice}>Read only when Health is available and authorized. Interval totals may include activity recorded during pauses and are separate from GPS or treadmill entries.</Text>
          {/* The action helper forwards this callback to TouchableOpacity.onPress. */}
          {/* eslint-disable-next-line react-hooks/refs */}
          {action(workoutBusy?'Reading Activity…':workoutHealth?'Refresh Workout Activity':'Read Workout Activity',()=>{void readWorkoutHealth();},workoutBusy||saving||saved)}
          {workoutHealth&&<Text style={styles.stat}>Health interval: {workoutHealth.steps===null?'—':workoutHealth.steps.toLocaleString()} steps · {workoutHealth.miles===null?'—':workoutHealth.miles.toFixed(2)} mi</Text>}{!!workoutMessage&&<Text style={styles.notice}>{workoutMessage}</Text>}
          <Text style={styles.stat}>Actual steps during this walk (optional)</Text><TextInput accessibilityLabel="Steps during this walk" keyboardType="number-pad" placeholder={workoutHealth?.steps===null||!workoutHealth?'Enter steps':`Health: ${workoutHealth.steps} steps (or override)`} value={stepsText} onChangeText={setStepsText} editable={!saved&&!saving} style={styles.stepInput}/>
          {/* eslint-disable-next-line react-hooks/refs -- helper forwards onPress; it does not invoke saveWalk during render. */}
          {action(saving?'Saving…':'Save Completed Walk',()=>{void saveWalk();},!canSaveSoulWalk||!complete||saving||saved)}<Text style={styles.localOnlyNote}>{isolatedTestWritesEnabled?'Isolated development database writes are enabled for this test project only. Production writes remain disabled.':'Account saving is paused pending tracking release approval. These entries remain on this device.'}</Text>{!!saveMessage&&<Text accessibilityRole="alert" style={styles.notice}>{saveMessage}</Text>}
        </View>
        <TouchableOpacity accessibilityRole="button" onPress={reset} style={styles.startWalkButton}><Text style={styles.startWalkText}>Start New Walk</Text></TouchableOpacity>
      </View>}
    </>}
    {section==='history'&&<>
    <WatchWorkoutHistory/>
    <View style={styles.card}>
      <Text style={styles.heading}>Soulanova · Saved guided walks</Text>
      <View style={styles.statRow}>
       <Text style={styles.stat}>Walks: {walks.length.toLocaleString()}</Text>
       <Text style={styles.stat}>Steps: {walks.reduce((sum,w)=>sum+(w.steps??0),0).toLocaleString()}</Text>
      </View>
      <View style={styles.statRow}>
       <Text style={styles.stat}>Miles: {walks.reduce((sum,w)=>sum+(w.distance_miles??0),0).toFixed(2)}</Text>
       <Text style={styles.stat}>Weeks: {new Set(walks.map(w=>w.week_number)).size}/12</Text>
      </View>
      <Text style={styles.notice}>{historyMessage}</Text>
      {walks.slice(0,10).map(w=><Text key={w.id} style={styles.historyItem}>{new Date(w.created_at).toLocaleDateString()} · Week {w.week_number}{w.walk_mode?` · ${w.walk_mode==='treadmill'?'Treadmill':'Outdoor'}${w.fitness_level?' · '+treadmillLevels[w.fitness_level].label:''}`:''} · {Number(w.duration_minutes).toFixed(1)} min{w.distance_miles!==null?` · ${Number(w.distance_miles).toFixed(2)} mi${w.distance_source==='outdoor_gps'?' GPS':w.distance_source==='treadmill_manual'?' actual':''}`:''}{w.steps!==null?` · ${w.steps} steps${w.steps_source?' · '+(w.steps_source==='manual'?'entered':'health data'):''}`:''}{w.treadmill_speed_mph!==null&&w.treadmill_speed_mph!==undefined?` · ${w.treadmill_speed_mph} mph actual`:''}{w.treadmill_incline_percent!==null&&w.treadmill_incline_percent!==undefined?` · ${w.treadmill_incline_percent}% incline actual`:''}</Text>)}
      {/* eslint-disable-next-line react-hooks/refs -- helper forwards the callback to the native button. */}
      {action(historyBusy?'Refreshing…':'Refresh History',()=>{void refreshHistory();},historyBusy)}
    </View>
    </>}
  </ScrollView>;
}
const styles=StyleSheet.create(premiumStyles({navTile:{backgroundColor:PREMIUM.paper,borderRadius:22,borderWidth:1,borderColor:PREMIUM.line,padding:15,marginTop:13,minHeight:84,flexDirection:'row',alignItems:'center',gap:13,shadowColor:PREMIUM.emeraldDeep,shadowOpacity:.06,shadowRadius:12,elevation:2},navArrow:{width:42,height:42,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:PREMIUM.emerald,borderColor:PREMIUM.gold,borderWidth:1},navTitle:{fontSize:18,fontWeight:'700',fontFamily:'Georgia',color:PREMIUM.ink},navSubtitle:{fontSize:13,color:PREMIUM.muted,marginTop:5},sectionBack:{marginTop:12,marginBottom:4},todayTitle:{fontSize:22,fontWeight:'800',color:'#173238'},todaySource:{fontSize:12,color:'#6A8079',marginTop:4},todayRow:{flexDirection:'row',gap:10,marginTop:15},todayMetric:{flex:1,backgroundColor:'#EAF4F0',borderRadius:12,padding:14},todayLabel:{fontSize:11,fontWeight:'800',color:'#617C72'},todayNumber:{fontSize:24,fontWeight:'800',color:'#086B63',marginTop:4},
 page:{flex:1,backgroundColor:'#F7F8F5'},container:{padding:22,paddingTop:Platform.OS==='android' ? (StatusBar.currentHeight ?? 24)+20 : 76,paddingBottom:45},
 back:{color:teal,fontSize:16,fontWeight:'700',marginBottom:16},title:{color:dark,fontSize:32,fontWeight:'800'},subtitle:{color:'#6A8079',fontSize:16,marginTop:5,marginBottom:16},
 card:{backgroundColor:'white',borderRadius:22,padding:17,borderWidth:1,borderColor:'#DCE8E2'},
 eyebrow:{color:teal,fontSize:12,fontWeight:'800',letterSpacing:1.5},phase:{color:dark,textAlign:'center',fontSize:22,fontWeight:'700',marginTop:15},
 clock:{color:teal,fontSize:56,textAlign:'center',fontWeight:'800',fontVariant:['tabular-nums'],marginVertical:7},
 track:{height:12,backgroundColor:'#DCE8E2',borderRadius:8,overflow:'hidden'},fill:{height:'100%',backgroundColor:teal},note:{textAlign:'center',color:'#657F78',marginTop:14},
 actions:{gap:10,marginTop:14},button:{backgroundColor:teal,borderRadius:12,padding:14,alignItems:'center'},disabled:{opacity:.4},buttonText:{color:'white',fontSize:16,fontWeight:'800'},
 notice:{fontSize:12,color:'#71817B',lineHeight:18,marginTop:15},heading:{color:dark,fontSize:23,fontWeight:'800',marginTop:28,marginBottom:12},
 saveSection:{marginTop:20},stepInput:{backgroundColor:'#F8FAF8',padding:14,borderRadius:12,borderWidth:1,borderColor:'#D9E7E1',marginTop:10,marginBottom:12,fontSize:17},
 statRow:{flexDirection:'row',justifyContent:'space-between',marginTop:12,gap:10},stat:{color:dark,fontSize:16,fontWeight:'700'},historyItem:{color:'#536E67',paddingVertical:8,borderBottomWidth:1,borderBottomColor:'#E4EDE8'},
 weeks:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',marginTop:8},week:{width:'23.5%',paddingVertical:10,paddingHorizontal:5,borderRadius:13,backgroundColor:'white',borderWidth:1,borderColor:'#DEE8E2',marginBottom:8,alignItems:'center'},selected:{borderColor:teal,borderWidth:2,backgroundColor:'#E7F2EC'},weekText:{fontSize:12,fontWeight:'800',color:dark},weekTextSelected:{color:teal},min:{fontSize:11,color:'#708780',marginTop:4},minSelected:{color:'#286657',fontWeight:'700'},
 walkPanel:{backgroundColor:'#FFFEFA',borderRadius:24,padding:17,borderWidth:1,borderColor:'#DCE8E2',shadowColor:'#173238',shadowOpacity:.06,shadowRadius:12,elevation:2},panelTitle:{color:dark,fontSize:23,fontWeight:'800',marginTop:5,marginBottom:12},modeRow:{flexDirection:'row',gap:9,marginBottom:13},modeButton:{flex:1,minHeight:46,justifyContent:'center',alignItems:'center',backgroundColor:'#F5F7F3',borderRadius:14,borderWidth:1,borderColor:'#D5E2DA',paddingHorizontal:7},modeButtonSelected:{backgroundColor:teal,borderColor:teal},modeButtonText:{color:'#45655C',fontSize:14,fontWeight:'800'},modeButtonTextSelected:{color:'white'},
 levelPanel:{backgroundColor:'#F1F4EA',borderColor:'#D9E3D4',borderWidth:1,borderRadius:17,padding:12,marginBottom:12},levelTitle:{fontSize:16,fontWeight:'800',color:'#21483F'},levelHint:{fontSize:11,color:'#6B7D73',marginTop:4,marginBottom:9,lineHeight:15},levelRow:{flexDirection:'row',gap:6},levelButton:{flex:1,minHeight:64,justifyContent:'center',alignItems:'center',paddingHorizontal:3,paddingVertical:7,borderRadius:13,borderWidth:1,borderColor:'#C9D8CA',backgroundColor:'#FFFEFA'},levelButtonSelected:{backgroundColor:teal,borderColor:teal},levelButtonText:{textAlign:'center',fontSize:11,fontWeight:'800',color:'#34594D'},levelButtonTextSelected:{color:'white'},levelButtonHint:{textAlign:'center',fontSize:9,color:'#708177',marginTop:4},levelButtonHintSelected:{color:'#E1F0E4'},
 durationCard:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,padding:12,marginTop:2,borderRadius:14,backgroundColor:'#EDF2E9'},durationCaption:{fontSize:10,fontWeight:'800',letterSpacing:.7,color:'#6A7E72'},durationValue:{fontSize:24,fontWeight:'800',color:teal,marginTop:2},durationPhases:{flexShrink:1,textAlign:'right',color:'#687B70',fontSize:10,lineHeight:15},sectionHeading:{color:dark,fontSize:15,fontWeight:'800',marginTop:14,marginBottom:2},gpsPanel:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,padding:11,marginTop:11,borderRadius:13,backgroundColor:'#F4F6F1',borderWidth:1,borderColor:'#E0E7DF'},gpsCopy:{flex:1},gpsTitle:{fontSize:12,fontWeight:'800',color:'#31584C'},gpsHint:{fontSize:10,color:'#738278',lineHeight:14,marginTop:3},voiceRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:10,paddingHorizontal:3},voiceLabel:{fontSize:13,fontWeight:'700',color:'#37594E'},startWalkButton:{backgroundColor:teal,borderRadius:14,minHeight:51,justifyContent:'center',alignItems:'center',marginTop:10,shadowColor:teal,shadowOpacity:.15,shadowRadius:8,elevation:2},startWalkText:{color:'white',fontSize:16,fontWeight:'800'},localOnlyNote:{fontSize:10,color:'#818B81',textAlign:'center',lineHeight:14,marginTop:8},
 guidancePanel:{padding:12,marginTop:12,borderRadius:16,borderWidth:1,borderColor:'#D8E3D8',backgroundColor:'#F5F6EF'},guidanceTitle:{fontSize:13,fontWeight:'800',color:'#31584C',marginBottom:8},guidanceRow:{flexDirection:'row',gap:7},guidanceMetric:{flex:1,minWidth:0,padding:8,borderRadius:11,borderWidth:1,borderColor:'#E0E6DC',backgroundColor:'#FFFEFA'},guidanceLabel:{fontSize:10,color:'#718076',fontWeight:'700'},guidanceValue:{fontSize:12,color:'#2E554A',fontWeight:'800',marginTop:4,lineHeight:17},guidanceHint:{fontSize:10,color:'#78847A',lineHeight:14,marginTop:8},sectionHeadingSmall:{fontSize:12,fontWeight:'800',color:'#385B50',marginTop:11,marginBottom:5},inputRow:{flexDirection:'row',gap:8},metricInput:{flex:1,minWidth:0,backgroundColor:'white',paddingHorizontal:10,paddingVertical:10,borderRadius:10,borderWidth:1,borderColor:'#D9E3DA',fontSize:12,color:dark},
 activePanel:{backgroundColor:'#FFFEFA',borderRadius:24,padding:17,borderWidth:1,borderColor:'#DCE8E2'},activeHeading:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},activeDuration:{fontSize:12,fontWeight:'800',color:'#5A786D',backgroundColor:'#EDF2E9',paddingHorizontal:11,paddingVertical:7,borderRadius:18},activeClock:{color:teal,fontSize:64,textAlign:'center',fontWeight:'800',fontVariant:['tabular-nums'],marginVertical:9},phaseLegend:{flexDirection:'row',justifyContent:'space-between',gap:4,marginTop:7},phaseLegendText:{fontSize:9,color:'#718076'},gpsStatus:{fontSize:11,color:'#63786E',lineHeight:16,marginTop:10},duringActions:{flexDirection:'row',gap:9,marginTop:12},primaryWalkAction:{flex:1,minHeight:50,justifyContent:'center',alignItems:'center',borderRadius:14,backgroundColor:teal},primaryWalkActionText:{color:'white',fontSize:16,fontWeight:'800'},resetWalkAction:{minWidth:83,minHeight:50,justifyContent:'center',alignItems:'center',paddingHorizontal:14,borderRadius:14,borderWidth:1,borderColor:'#D5E0D8',backgroundColor:'#F5F7F3'},resetWalkText:{fontSize:13,fontWeight:'800',color:'#4D6A60'},
 summaryDuration:{fontSize:32,fontWeight:'800',color:teal,marginVertical:4},summaryMetric:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',padding:13,marginTop:12,backgroundColor:'#EDF2E9',borderRadius:13},summaryMetricLabel:{fontSize:12,fontWeight:'700',color:'#61766B'},summaryMetricValue:{fontSize:17,fontWeight:'800',color:teal},summaryMetrics:{gap:8,marginTop:12}
},{"title":"title","subtitle":"body","back":"backLink","card":"surface","navTile":"surface","walkPanel":"surface","activePanel":"surface","heading":"section","panelTitle":"section","startWalkButton":"primary","startWalkText":"primaryText","button":"primary","buttonText":"primaryText","stepInput":"input","notice":"caption"}));
