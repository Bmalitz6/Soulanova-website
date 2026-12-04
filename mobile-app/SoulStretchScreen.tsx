import { premiumStyles } from './design/styles';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useAudioPlayer } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import VideoOutputControls from './VideoOutputControls';
import { STRETCH_MOVEMENTS, STRETCH_ROUTINES, stretchVideoSources, type StretchMovement } from './stretchingCatalog';
import { STRETCH_NARRATION_MANIFEST, getApprovedStretchNarrationSource } from './stretchingNarration';
import { calculateStretchProgramSeconds, createPlaybackOperationQueue, createStretchTimeline, nextStretchTimelineSegment, pauseStretchTimeline, previousStretchTimelineSegment, restartStretchTimeline, resumeStretchTimeline, resolveStretchSegment, shouldAutoStartStretchMedia, shouldPauseStretchForNarrationInterruption, startStretchTimeline, stretchProgramMovementIds, tickStretchTimeline, waitForStretchVideoReady, type StretchTimeline } from './stretchingPlayback';
import { usePauseWorkoutOnAppExit } from './workoutAppLifecycle';
import { appendStretchCompletion, loadStretchHistory, type StretchHistoryItem } from './stretchHistory';

const TEAL='#086B63', INK='#173238', MUTED='#71827B', BG='#F7F8F5';
const programArtwork = require('./assets/programs/stretching-instructor-approved.png');
type Props={onBack:()=>void;memberId:string|null};
let stretchDiagnosticSequence=0;
let stretchPlayerSequence=0;
const STRETCH_DIAGNOSTIC_LIMIT=240;
function logStretchDiagnostic(event:string,details:Record<string,unknown>={}){
 if(!__DEV__||stretchDiagnosticSequence>=STRETCH_DIAGNOSTIC_LIMIT)return;
 stretchDiagnosticSequence++;
 console.info('[SoulStretchDiag]',JSON.stringify({sequence:stretchDiagnosticSequence,at:Date.now(),event,...details}));
}
function diagnosticVideoSourceId(source:unknown){
 if(typeof source==='string')return source.split('/').pop()??'uri';
 if(typeof source==='number')return 'asset-'+source;
 if(source&&typeof source==='object'){
  const value=source as {uri?:unknown;assetId?:unknown};
  if(typeof value.uri==='string')return value.uri.split('/').pop()??'uri';
  if(typeof value.assetId==='string'||typeof value.assetId==='number')return 'asset-'+value.assetId;
 }
 return source===null?'none':'unknown';
}

export default function SoulStretchScreen({onBack,memberId}:Props){
 const [category,setCategory]=useState('All');
 const [level,setLevel]=useState<'Beginner'|'Intermediate'|'Advanced'>('Beginner');
 const [movement,setMovement]=useState<StretchMovement|null>(null);
 const [routine,setRoutine]=useState<typeof STRETCH_ROUTINES[number]|null>(null);
 const [timeline,setTimeline]=useState<StretchTimeline>(()=>createStretchTimeline([]));
 const timelineRef=useRef(timeline);
 const [playbackVersion,setPlaybackVersion]=useState(0);
 const [mediaError,setMediaError]=useState(false);
 const [mediaPlaying,setMediaPlaying]=useState(false);
 const [narrationOn,setNarrationOn]=useState(true);
 const narrationOnRef=useRef(narrationOn);
 const [narrationVolume,setNarrationVolume]=useState(0.8);
 const [history,setHistory]=useState<StretchHistoryItem[]>([]);
 const [historyError,setHistoryError]=useState(false);
 const [saving,setSaving]=useState(false);
 const [showExerciseLibrary,setShowExerciseLibrary]=useState(false);
 const saveLock=useRef(false),historyRequest=useRef(0),mediaGeneration=useRef(0),readyMediaGeneration=useRef(-1),lastMediaKey=useRef<string|null>(null),lastTimelineStatus=useRef<StretchTimeline['status']>('idle'),lastPlaybackVersion=useRef(0),lastTick=useRef(0);
 const expectedNarrationPlaying=useRef(false),narrationHasStarted=useRef(false),pauseIntent=useRef(false);
 const videoView=useRef<VideoView>(null);
 const audioQueue=useRef(createPlaybackOperationQueue());
 const finishRoutineRef=useRef<()=>void>(()=>{});
 const historyScope=useRef({active:false});
 const pendingCompletion=useRef<(StretchHistoryItem&{completionId:string})|null>(null);
 const segment= routine ? resolveStretchSegment(routine,timeline.segmentIndex) : null;
 const current=routine&&segment ? STRETCH_MOVEMENTS.find(item=>item.id===segment.movementId)??null : movement;
 const currentDisplayName=current?.displayName??current?.name??'';
 const currentMovementId=current?.id;
 const currentFile=current?.file;
 const upcomingSegment=routine&&segment&&timeline.segmentIndex<timeline.segmentDurationsMs.length-1?resolveStretchSegment(routine,timeline.segmentIndex+1):null;
 const upcoming=upcomingSegment?STRETCH_MOVEMENTS.find(item=>item.id===upcomingSegment.movementId)??null:null;
 const upcomingDisplayName=upcoming?.displayName??upcoming?.name??null;
 const storageKey=`soulanova-stretch-history-v1:${memberId??'guest'}`;
 const currentNarration=current?STRETCH_NARRATION_MANIFEST.assets.find(asset=>asset.movementId===current.id):undefined;
 // Keep hook source stable; the coordinator performs exactly one explicit replace per segment.
 const player=useVideoPlayer(stretchVideoSources['IMG_4097.mov'],p=>{p.loop=true;p.muted=true;p.keepScreenOnWhilePlaying=true;p.allowsExternalPlayback=true;p.timeUpdateEventInterval=__DEV__?1:0});
 // Narration and the muted video share iOS AVAudioSession. Keep it active when
 // narration reaches its natural end so expo-audio cannot deactivate the
 // session underneath the still-playing video.
 // Keep narration seek/play commands in the synchronized local player. iOS
 // still routes its audio session to an AirPlay output selected for the video.
 const audio=useAudioPlayer(null,{updateInterval:500,keepAudioSessionActive:true,allowsExternalPlayback:false});
 const videoRef=useRef(player),audioRef=useRef(audio);
 const [videoPlayerIdentity]=useState(()=> 'stretch-video-'+(++stretchPlayerSequence));
 const lastAudioDiagnosticState=useRef('');
 const categories=useMemo(()=>['All',...Array.from(new Set(STRETCH_MOVEMENTS.map(item=>item.category)))],[]);
 const visible=category==='All'?STRETCH_MOVEMENTS:STRETCH_MOVEMENTS.filter(item=>item.category===category);
 const selectedRoutines=STRETCH_ROUTINES.filter(item=>item.collection==='level'&&item.level===level);
 const bodyRoutines=STRETCH_ROUTINES.filter(item=>item.collection==='body-area');

 const phase=timeline.status;
 const isPaused=phase==='paused';
 const transitionRemaining=Math.ceil(timeline.transitionRemainingMs/1000);
 const totalWorkoutMs=timeline.segmentDurationsMs.reduce((sum,duration)=>sum+duration,0)+Math.max(0,timeline.segmentDurationsMs.length-1)*timeline.transitionMs;
 const completedWorkoutMs=phase==='complete'?totalWorkoutMs:timeline.segmentDurationsMs.slice(0,timeline.segmentIndex).reduce((sum,duration)=>sum+duration,0)+Math.max(0,timeline.segmentIndex)*timeline.transitionMs+(timeline.segmentDurationsMs[timeline.segmentIndex]??0)-timeline.remainingMs;
 const diagnostic=useCallback((event:string,details:Record<string,unknown>={})=>{
  const active=timelineRef.current;
  const activeSegment=routine?resolveStretchSegment(routine,active.segmentIndex):null;
  const diagnosticMovement=activeSegment?STRETCH_MOVEMENTS.find(item=>item.id===activeSegment.movementId)??null:movement;
  const diagnosticNarration=diagnosticMovement?STRETCH_NARRATION_MANIFEST.assets.find(asset=>asset.movementId===diagnosticMovement.id):undefined;
  logStretchDiagnostic(event,{
   movementId:activeSegment?.movementId??movement?.id??null,segmentIndex:active.segmentIndex,round:activeSegment?.round??null,
   timelineStatus:active.status,timelineRemainingMs:active.remainingMs,transitionRemainingMs:active.transitionRemainingMs,
   videoPlayerIdentity,videoSourceId:diagnosticMovement?.file??null,videoStatus:player.status,videoPlaying:player.playing,
   videoCurrentTime:player.currentTime,videoDuration:player.duration,videoBufferedPosition:player.bufferedPosition,
   audioPlayerIdentity:audio.id,audioSourceId:diagnosticNarration?.filename??null,audioPlaying:audio.playing,
   audioLoaded:audio.isLoaded,audioBuffering:audio.isBuffering,audioCurrentTime:audio.currentTime,audioDuration:audio.duration,
   generation:mediaGeneration.current,...details,
  });
 },[routine,movement,videoPlayerIdentity,player,audio]);
 const updateTimeline=useCallback((update:(current:StretchTimeline)=>StretchTimeline,event='timeline.update')=>{
  const before=timelineRef.current,next=update(before);timelineRef.current=next;setTimeline(next);
  if(before.segmentIndex!==next.segmentIndex){
   mediaGeneration.current++;readyMediaGeneration.current=-1;expectedNarrationPlaying.current=false;setMediaPlaying(false);videoRef.current.pause();audioRef.current.pause();
   diagnostic('segment.timeline-change',{fromSegment:before.segmentIndex,toSegment:next.segmentIndex,fromStatus:before.status,toStatus:next.status});
  }else if(before.status!==next.status)diagnostic(event,{fromStatus:before.status,toStatus:next.status,segmentIndex:next.segmentIndex});
 },[diagnostic]);

 useEffect(()=>{const scope={active:true};historyScope.current=scope;const request=++historyRequest.current;loadStretchHistory(AsyncStorage,storageKey).then(value=>{if(scope.active&&historyRequest.current===request){setHistory(value);setHistoryError(false)}}).catch(error=>{console.warn('SoulStretch history read failed',error);if(scope.active&&historyRequest.current===request)setHistoryError(true)});return()=>{scope.active=false}},[storageKey]);
 usePauseWorkoutOnAppExit(()=>{diagnostic('app.lifecycle.pause');pauseIntent.current=true;expectedNarrationPlaying.current=false;setMediaPlaying(false);videoRef.current.pause();audioRef.current.pause();updateTimeline(pauseStretchTimeline,'app.lifecycle.timeline-pause')});
 useEffect(()=>{narrationOnRef.current=narrationOn;audioRef.current.volume=narrationOn?narrationVolume:0},[narrationOn,narrationVolume]);

 const finishRoutine=async()=>{
  if(!routine||saveLock.current||timelineRef.current.status!=='complete')return;
  diagnostic('workout.completion.save');
  mediaGeneration.current++;readyMediaGeneration.current=-1;saveLock.current=true;setSaving(true);videoRef.current.pause();audioRef.current.pause();
  const request=++historyRequest.current,scope=historyScope.current;
  pendingCompletion.current??={routineId:routine.id,title:routine.title,completedAt:new Date().toISOString(),movementCount:routine.segmentCount,completionId:globalThis.crypto?.randomUUID?.()??('stretch:'+Date.now()+':'+Math.random().toString(36).slice(2))};
  try{const updated=await appendStretchCompletion(AsyncStorage,storageKey,pendingCompletion.current);if(scope.active&&historyRequest.current===request){setHistory(updated);setHistoryError(false);pendingCompletion.current=null}}
  catch(error){console.warn('SoulStretch history save failed',error);if(scope.active&&historyRequest.current===request){setHistoryError(true);Alert.alert('Progress not saved','Existing history was preserved. Tap Save Progress to retry.')}}
  finally{saveLock.current=false;if(scope.active&&historyRequest.current===request)setSaving(false)}
 };
 useEffect(()=>{finishRoutineRef.current=()=>{void finishRoutine()}});
 useEffect(()=>{if(phase==='complete')finishRoutineRef.current()},[phase]);

 // One elapsed-time clock controls exercise and transition durations. It pauses in background.
 useEffect(()=>{
  if((phase!=='playing'&&phase!=='transition')||(phase==='playing'&&!mediaPlaying))return;
  lastTick.current=Date.now();
  const timer=setInterval(()=>{const now=Date.now();const elapsed=now-lastTick.current;lastTick.current=now;updateTimeline(state=>tickStretchTimeline(state,elapsed))},500);
  return()=>clearInterval(timer);
 },[phase,mediaPlaying,routine?.id,updateTimeline]);

 // A single coordinator owns source replacement, start, pause and resume.
 useEffect(()=>{
  if(!routine||!current||!currentFile)return;
  const key=routine.id+':'+timeline.segmentIndex+':'+currentMovementId;
  const newSegment=lastMediaKey.current!==key;
  const previousStatus=lastTimelineStatus.current;
  const explicitRestart=playbackVersion!==lastPlaybackVersion.current;
  const generation=newSegment?++mediaGeneration.current:mediaGeneration.current;
  let staleOperationLogged=false;
  const isCurrent=()=>{
   const valid=generation===mediaGeneration.current;
   if(!valid&&!staleOperationLogged){staleOperationLogged=true;diagnostic('operation.ignoredStale',{operationGeneration:generation,currentGeneration:mediaGeneration.current,segmentKey:key})}
   return valid;
  };
  const narrationSource=getApprovedStretchNarrationSource(current.id);
  if(newSegment){
   lastMediaKey.current=key;readyMediaGeneration.current=-1;expectedNarrationPlaying.current=false;narrationHasStarted.current=false;videoRef.current.pause();audioRef.current.pause();
   diagnostic('segment.prepare',{programId:routine.id,videoSourceId:currentFile,action:'replaceAsync'});
  }
  if(phase==='playing'){
   const startTogether=async(resetVideo:boolean,resetAudio:boolean)=>{
    try{
     const ready=await waitForStretchVideoReady(videoRef.current,isCurrent);
     diagnostic('video.readiness.result',{ready,expectedStatus:'readyToPlay'});
     if(!ready){if(isCurrent())throw new Error('Video player did not reach readyToPlay');return}
     readyMediaGeneration.current=generation;
     if(!isCurrent()||!shouldAutoStartStretchMedia(timelineRef.current.status,pauseIntent.current))return;
     if(resetVideo)videoRef.current.currentTime=0;
     if(narrationSource!==null&&narrationOnRef.current){
      if(resetAudio){diagnostic('audio.seek.begin',{seconds:0});await audioRef.current.seekTo(0);diagnostic('audio.seek.complete',{seconds:0})}
      if(!isCurrent()||!shouldAutoStartStretchMedia(timelineRef.current.status,pauseIntent.current))return;
      diagnostic('media.play.command',{audioEnabled:true});videoRef.current.play();expectedNarrationPlaying.current=true;audioRef.current.play();
     }else if(isCurrent()&&shouldAutoStartStretchMedia(timelineRef.current.status,pauseIntent.current)){diagnostic('media.play.command',{audioEnabled:false});videoRef.current.play()}
    }catch(error){diagnostic('media.start.error',{message:String(error)});console.warn('SoulStretch synchronized playback start failed',error);if(isCurrent()){pauseIntent.current=true;expectedNarrationPlaying.current=false;videoRef.current.pause();audioRef.current.pause();setMediaError(true);updateTimeline(pauseStretchTimeline,'media.start.error.pause')}}
   };
   if(newSegment){
    const begin=async()=>{
     const replaceStartedAt=Date.now();diagnostic('video.replaceAsync.begin',{videoSourceId:currentFile});
     await videoRef.current.replaceAsync(stretchVideoSources[currentFile]);
     diagnostic('video.replaceAsync.resolved',{videoSourceId:currentFile,elapsedMs:Date.now()-replaceStartedAt,status:videoRef.current.status});
     if(!isCurrent())return;
     const ready=await waitForStretchVideoReady(videoRef.current,isCurrent);
     diagnostic('video.readiness.result',{ready,expectedStatus:'readyToPlay',videoSourceId:currentFile});
     if(!ready){if(isCurrent())throw new Error('Video player did not reach readyToPlay');return}
     readyMediaGeneration.current=generation;
     if(!isCurrent())return;
     videoRef.current.currentTime=0;
     if(narrationSource!==null){
      diagnostic('audio.replace.begin',{audioSourceId:currentNarration?.filename??null});
      audioRef.current.replace(narrationSource);
      if(narrationOnRef.current){diagnostic('audio.seek.begin',{seconds:0});await audioRef.current.seekTo(0);diagnostic('audio.seek.complete',{seconds:0})}
     }
     if(isCurrent()&&shouldAutoStartStretchMedia(timelineRef.current.status,pauseIntent.current)){
      diagnostic('media.play.command',{audioEnabled:narrationOnRef.current&&narrationSource!==null});
      videoRef.current.play();
      if(narrationOnRef.current&&narrationSource!==null){expectedNarrationPlaying.current=true;audioRef.current.play()}
     }
    };
    void audioQueue.current(isCurrent,begin).catch(error=>{diagnostic('segment.prepare.error',{videoSourceId:currentFile,message:String(error)});console.warn('SoulStretch media change failed',error);if(isCurrent())setMediaError(true)});
   }else if(explicitRestart){
    diagnostic('control.restart',{generation});
    void audioQueue.current(isCurrent,()=>startTogether(true,true)).catch(error=>{diagnostic('media.restart.error',{message:String(error)})});
   }else if(previousStatus==='paused'){
    diagnostic('control.resume',{generation});
    void audioQueue.current(isCurrent,()=>startTogether(false,false)).catch(error=>diagnostic('media.resume.error',{message:String(error)}));
   }else if(previousStatus!=='playing'){
    void audioQueue.current(isCurrent,()=>startTogether(false,false)).catch(error=>diagnostic('media.start.error',{message:String(error)}));
   }
  }else{
   if(previousStatus==='playing'||previousStatus==='transition')diagnostic(phase==='paused'?'control.pause':'transition.pause',{generation});
   expectedNarrationPlaying.current=false;videoRef.current.pause();audioRef.current.pause();
   if(newSegment)void audioQueue.current(isCurrent,async()=>{
    const startedAt=Date.now();diagnostic('video.replaceAsync.begin',{videoSourceId:currentFile});
    await videoRef.current.replaceAsync(stretchVideoSources[currentFile]);
    if(!isCurrent())return;
    const ready=await waitForStretchVideoReady(videoRef.current,isCurrent);
    diagnostic('video.readiness.result',{ready,expectedStatus:'readyToPlay',videoSourceId:currentFile,elapsedMs:Date.now()-startedAt});
    if(!ready){if(isCurrent())throw new Error('Video player did not reach readyToPlay');return}
    readyMediaGeneration.current=generation;
    videoRef.current.currentTime=0;
    if(narrationSource!==null){diagnostic('audio.replace.begin',{audioSourceId:currentNarration?.filename??null});audioRef.current.replace(narrationSource)}
   }).catch(error=>{diagnostic('segment.prepare.error',{message:String(error)});if(isCurrent())setMediaError(true)});
  }
  lastTimelineStatus.current=phase;
  lastPlaybackVersion.current=playbackVersion;
 },[routine,current,currentMovementId,currentFile,currentNarration?.filename,timeline.segmentIndex,phase,playbackVersion,player,audio,diagnostic,updateTimeline]);

 useEffect(()=>{
  const generation=mediaGeneration.current;
  const status=player.addListener('statusChange',event=>{
   diagnostic('video.statusChange',{eventStatus:event.status,oldStatus:event.oldStatus,error:event.error?.message??null,eventGeneration:generation});
   if(generation!==mediaGeneration.current){diagnostic('video.event.ignoredStale',{type:'statusChange',eventGeneration:generation});return}
  if(event.status==='error'){pauseIntent.current=true;expectedNarrationPlaying.current=false;setMediaError(true);setMediaPlaying(false);updateTimeline(pauseStretchTimeline,'video.error.pause')}
  });
  const playing=player.addListener('playingChange',event=>{
   diagnostic('video.playingChange',{eventIsPlaying:event.isPlaying,oldIsPlaying:event.oldIsPlaying,eventGeneration:generation});
   if(generation!==mediaGeneration.current){diagnostic('video.event.ignoredStale',{type:'playingChange',eventGeneration:generation});return}
   if(event.isPlaying&&readyMediaGeneration.current!==generation){diagnostic('video.event.ignoredBeforeReady',{type:'playingChange',eventGeneration:generation,readyGeneration:readyMediaGeneration.current});setMediaPlaying(false);return}
   if(event.isPlaying||!player.playing)setMediaPlaying(event.isPlaying);
  });
  const source=player.addListener('sourceChange',event=>{
   diagnostic('video.sourceChange',{eventGeneration:generation,sourceId:diagnosticVideoSourceId(event.source),oldSourceId:diagnosticVideoSourceId(event.oldSource)});
   if(generation!==mediaGeneration.current)diagnostic('video.event.ignoredStale',{type:'sourceChange',eventGeneration:generation});
  });
  const sourceLoad=player.addListener('sourceLoad',event=>{
   diagnostic('video.sourceLoad',{eventGeneration:generation,eventSourceId:diagnosticVideoSourceId(event.videoSource),loadedDuration:event.duration,videoTrackCount:event.availableVideoTracks.length,audioTrackCount:event.availableAudioTracks.length,subtitleTrackCount:event.availableSubtitleTracks.length});
   if(generation!==mediaGeneration.current)diagnostic('video.event.ignoredStale',{type:'sourceLoad',eventGeneration:generation});
  });
  const ended=player.addListener('playToEnd',()=>diagnostic('video.playToEnd',{eventGeneration:generation,nativeLoopEnabled:player.loop}));
  let lastVideoPosition=-2;
  const position=player.addListener('timeUpdate',event=>{
   if(Math.abs(event.currentTime-lastVideoPosition)>=2||event.currentTime<lastVideoPosition){
    lastVideoPosition=event.currentTime;
    diagnostic('video.position',{eventGeneration:generation,eventCurrentTime:event.currentTime,eventBufferedPosition:event.bufferedPosition});
   }
  });
  const audioStatus=audio.addListener('playbackStatusUpdate',event=>{
   const stateKey=[event.playing,event.isLoaded,event.isBuffering,event.didJustFinish,event.error??''].join(':');
   if(stateKey!==lastAudioDiagnosticState.current){lastAudioDiagnosticState.current=stateKey;diagnostic('audio.status',{eventGeneration:generation,playing:event.playing,loaded:event.isLoaded,buffering:event.isBuffering,didJustFinish:event.didJustFinish,error:event.error??null,currentTime:event.currentTime,duration:event.duration,sourceId:currentNarration?.filename??null})}
   if(generation!==mediaGeneration.current){diagnostic('audio.event.ignoredStale',{type:'playbackStatusUpdate',eventGeneration:generation});return}
   if(event.didJustFinish){expectedNarrationPlaying.current=false;return}
   if(event.playing){narrationHasStarted.current=true;return}
   if(event.error&&timelineRef.current.status==='playing'){
    diagnostic('audio.error.pauseWorkout',{error:event.error});pauseIntent.current=true;expectedNarrationPlaying.current=false;setMediaError(true);videoRef.current.pause();updateTimeline(pauseStretchTimeline,'audio.error.pause');return;
   }
   const interrupted=shouldPauseStretchForNarrationInterruption({expectedNarrationPlaying:expectedNarrationPlaying.current,narrationHasStarted:narrationHasStarted.current,timelineStatus:timelineRef.current.status,videoPlaying:videoRef.current.playing,audioLoaded:event.isLoaded,audioBuffering:event.isBuffering,audioDuration:event.duration,audioCurrentTime:event.currentTime});
   if(interrupted){diagnostic('audio.interruption.detected');pauseIntent.current=true;expectedNarrationPlaying.current=false;videoRef.current.pause();updateTimeline(pauseStretchTimeline,'audio.interruption.pause')}
  });
  return()=>{status.remove();playing.remove();source.remove();sourceLoad.remove();ended.remove();position.remove();audioStatus.remove()};
 },[player,audio,routine?.id,movement?.id,currentNarration?.filename,timeline.segmentIndex,phase,playbackVersion,diagnostic,updateTimeline]);
 useEffect(()=>()=>{mediaGeneration.current++;readyMediaGeneration.current=-1;videoRef.current.pause();audioRef.current.pause()},[]);

 const selectRoutine=(item:typeof STRETCH_ROUTINES[number])=>{
  pauseIntent.current=false;diagnostic('routine.select',{programId:item.id});mediaGeneration.current++;readyMediaGeneration.current=-1;setMediaPlaying(false);videoRef.current.pause();audioRef.current.pause();pendingCompletion.current=null;saveLock.current=false;setMediaError(false);
  lastMediaKey.current=null;lastTimelineStatus.current='idle';lastPlaybackVersion.current=playbackVersion;
  const orderedMovementIds=stretchProgramMovementIds(item);
  const durations=orderedMovementIds.map(id=>(STRETCH_MOVEMENTS.find(move=>move.id===id)?.durationSeconds??0)*1000);
  const next=createStretchTimeline(durations);timelineRef.current=next;setTimeline(next);setRoutine(item);setMovement(null);
 };
 const togglePause=()=>{
  if(phase==='idle'){pauseIntent.current=false;diagnostic('control.start');setMediaError(false);updateTimeline(startStretchTimeline,'control.start.timeline');setPlaybackVersion(value=>value+1);return}
  if(phase==='paused'){pauseIntent.current=false;diagnostic('control.resume');setMediaError(false);updateTimeline(resumeStretchTimeline,'control.resume.timeline');return}
  if(phase==='playing'||phase==='transition'){pauseIntent.current=true;expectedNarrationPlaying.current=false;setMediaPlaying(false);videoRef.current.pause();audioRef.current.pause();diagnostic('control.pause');updateTimeline(pauseStretchTimeline,'control.pause.timeline')}
 };
 const manualNext=()=>{if(!routine||timeline.segmentIndex>=timeline.segmentDurationsMs.length-1)return;pauseIntent.current=false;diagnostic('control.next');updateTimeline(nextStretchTimelineSegment,'control.next.timeline');setPlaybackVersion(value=>value+1)};
 const manualPrevious=()=>{if(!routine||phase==='idle'||phase==='complete')return;pauseIntent.current=false;diagnostic('control.previous');updateTimeline(previousStretchTimelineSegment,'control.previous.timeline');setPlaybackVersion(value=>value+1)};
 const restart=()=>{if(!routine)return;pauseIntent.current=false;diagnostic('control.restart');mediaGeneration.current++;readyMediaGeneration.current=-1;setMediaPlaying(false);setMediaError(false);updateTimeline(restartStretchTimeline,'control.restart.timeline');setPlaybackVersion(value=>value+1)};
 const retrySegment=()=>{
  pauseIntent.current=false;diagnostic('control.retry');setMediaPlaying(false);setMediaError(false);mediaGeneration.current++;readyMediaGeneration.current=-1;lastMediaKey.current=null;
  updateTimeline(state=>({...state,status:'playing',remainingMs:state.segmentDurationsMs[state.segmentIndex]??0,pausedFrom:undefined}));
  setPlaybackVersion(value=>value+1);
 };
 const leavePlayer=()=>{pauseIntent.current=true;diagnostic('control.leave');mediaGeneration.current++;readyMediaGeneration.current=-1;setMediaPlaying(false);videoRef.current.pause();audioRef.current.pause();setRoutine(null);setMovement(null);setMediaError(false);const next=createStretchTimeline([]);timelineRef.current=next;setTimeline(next)};
 const movementDurationMap=Object.fromEntries(STRETCH_MOVEMENTS.map(item=>[item.id,item.durationSeconds]));
 const formatDuration=(seconds:number)=>`${Math.floor(seconds/60)}:${String(Math.round(seconds%60)).padStart(2,'0')}`;

 return <SafeAreaView style={s.safe}><StatusBar barStyle="dark-content"/><ScrollView contentContainerStyle={s.page}>
  <View style={s.header}><TouchableOpacity onPress={routine||movement?leavePlayer:onBack} accessibilityRole="button" style={s.back}><Ionicons name="arrow-back" size={18} color={TEAL}/><Text style={s.backText}>{routine||movement?'Stretching':'Programs'}</Text></TouchableOpacity><Text style={s.brand}>SOULANOVA</Text></View>
  {routine&&current?<>
   <Text style={s.eyebrow}>{phase==='complete'?'WORKOUT COMPLETE':`${routine.level.toUpperCase()} · ROUND ${segment?.round??1} · SEGMENT ${segment?.segmentNumber??1} OF ${routine.segmentCount}`}</Text>
   <Text style={s.title}>{routine.title}</Text><Text style={s.subtitle}>{currentDisplayName} · {segment?.remainingSegments??0} remaining</Text>
   <View style={[s.videoFrame,(phase==='transition'||(phase==='paused'&&timeline.pausedFrom==='transition'))&&s.transitionFrame,phase==='complete'&&s.completeFrame]}>
    {mediaError?<View style={s.transitionContent}><Text style={s.transitionTitle}>Playback paused</Text><Text style={s.transitionSubtitle}>The movement could not continue. Retry this segment to keep your place.</Text><Button title="Retry movement" icon="refresh" onPress={retrySegment} primary/></View>
     :phase==='transition'||(phase==='paused'&&timeline.pausedFrom==='transition')?<View style={s.transitionContent}><Text style={s.transitionEyebrow}>NEXT MOVEMENT</Text><Text style={s.transitionTitle}>{upcomingDisplayName??'Routine complete'}</Text>{upcoming&&<Image source={programArtwork} style={s.nextImage} resizeMode="cover"/>}<Text style={s.countdown}>{'Starting in '+transitionRemaining}</Text>{upcoming&&<Button title="Next now" icon="play-skip-forward" onPress={manualNext} primary/>}</View>
     :phase==='complete'?<View style={s.transitionContent}><Ionicons name="checkmark-circle" size={52} color="#fff"/><Text style={s.transitionTitle}>Great work</Text><Text style={s.transitionSubtitle}>{routine.title} · {routine.segmentCount} segments</Text><Button title={saving?'Saving…':historyError?'Save Progress':'Back to programs'} icon="checkmark" onPress={historyError?()=>void finishRoutine():leavePlayer} primary disabled={saving}/></View>
    :<VideoView ref={videoView} player={player} style={s.video} contentFit="contain"/>}
   </View>
   {phase!=='transition'&&phase!=='complete'&&!(phase==='paused'&&timeline.pausedFrom==='transition')&&<View style={s.timerCard}><Text style={s.timerLabel}>{phase==='idle'?'READY WHEN YOU ARE':'TIME LEFT IN THIS MOVEMENT'}</Text><Text style={s.timer}>{formatDuration(timeline.remainingMs/1000)}</Text><Text style={s.instruction}>{current.instruction}</Text><Text style={s.meta}>{currentNarration?.approvalStatus==='owner-approved'?'Miriam voice guidance':'Narration unavailable for this movement'}</Text></View>}
   {routine&&phase!=='complete'&&<View style={s.movementSummary}><View style={s.movementRow}><View style={{flex:1,minWidth:0}}><Text style={s.summaryLabel}>NOW</Text><Text style={s.summaryMovement} numberOfLines={2}>{currentDisplayName}</Text></View><Text style={s.summaryTime}>{formatDuration((totalWorkoutMs-completedWorkoutMs)/1000)} left</Text></View>{upcoming&&<View style={s.movementNext}><Text style={s.summaryLabel}>UP NEXT</Text><Text style={s.summaryUpcoming} numberOfLines={2}>{upcomingDisplayName}</Text></View>}</View>}
   {routine&&<View accessibilityRole="progressbar" accessibilityLabel="SoulStretch workout progress" accessibilityValue={{min:0,max:100,now:Math.round(totalWorkoutMs?Math.min(100,completedWorkoutMs/totalWorkoutMs*100):0)}} style={s.progressTrack}><View style={[s.progressFill,{width:`${totalWorkoutMs?Math.min(100,completedWorkoutMs/totalWorkoutMs*100):0}%`}]}/></View>}
   {phase!=='complete'&&<View style={s.audioCard}><View style={s.audioHead}><Text style={s.audioTitle}>Miriam narration</Text><TouchableOpacity accessibilityRole="switch" accessibilityState={{checked:narrationOn}} onPress={()=>setNarrationOn(value=>!value)} style={s.toggle}><Text style={s.toggleText}>{narrationOn?'ON':'OFF'}</Text></TouchableOpacity></View><Text style={s.meta}>{currentNarration?.approvalStatus==='owner-approved'?'Synchronized voice track · separate volume':'Narration unavailable for this movement'}</Text><View style={s.volumeRow}><Button title="Quieter" icon="volume-low" onPress={()=>setNarrationVolume(Math.max(0,narrationVolume-.1))} disabled={!narrationOn}/><Text style={s.volumeText}>{Math.round(narrationVolume*100)}%</Text><Button title="Louder" icon="volume-high" onPress={()=>setNarrationVolume(Math.min(1,narrationVolume+.1))} disabled={!narrationOn}/></View></View>}
   {phase!=='complete'&&<View style={s.playerControls}><IconButton title="Previous movement" icon="play-skip-back" onPress={manualPrevious} disabled={timeline.segmentIndex===0||phase==='idle'}/><IconButton title={phase==='idle'||isPaused?'Play workout':'Pause workout'} icon={phase==='idle'||isPaused?'play':'pause'} onPress={togglePause} primary/><IconButton title="Next movement" icon="play-skip-forward" onPress={manualNext} disabled={timeline.segmentIndex>=timeline.segmentDurationsMs.length-1}/><IconButton title="Restart workout" icon="refresh" onPress={restart}/></View>}
   {phase!=='complete'&&<><VideoOutputControls player={player}/><IconButton title="Full screen video" icon="expand" onPress={()=>{try{void videoView.current?.enterFullscreen()}catch{setMediaError(true)}}}/></>}
   <Text style={s.meta}>Estimated routine {formatDuration(calculateStretchProgramSeconds(routine,movementDurationMap))} · {routine.uniqueMovementCount} unique movements · {routine.rounds} round{routine.rounds===1?'':'s'}</Text>
  </>:movement?<><Text style={s.eyebrow}>{movement.category.toUpperCase()} · MOVEMENT VIDEO</Text><Text style={s.title}>{movement.displayName??movement.name}</Text><Text style={s.subtitle}>{movement.instruction}</Text><View style={s.videoFrame}><VideoView ref={videoView} player={player} style={s.video} contentFit="contain"/></View><VideoOutputControls player={player}/><Button title="Back to Stretching" icon="arrow-back" onPress={()=>setMovement(null)}/></>:<>
   <Text style={s.eyebrow}>SOULANOVA · MOBILITY</Text><Text style={s.title}>SoulStretch</Text><Text style={s.subtitle}>24 guided programs · 22 movement videos · Miriam narration.</Text>
   <Text style={s.section}>Choose your level</Text><View style={s.levels}>{(['Beginner','Intermediate','Advanced'] as const).map(item=><TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{selected:level===item}} onPress={()=>setLevel(item)} style={[s.level,level===item&&s.levelActive]}><Text style={[s.levelText,level===item&&s.levelTextActive]}>{item}</Text></TouchableOpacity>)}</View>
   {selectedRoutines.map(item=><RoutineCard key={item.id} item={item} onPress={()=>selectRoutine(item)} duration={formatDuration(calculateStretchProgramSeconds(item,movementDurationMap))}/>)}
   <Text style={s.section}>Stretch by body area</Text>{bodyRoutines.map(item=><RoutineCard key={item.id} item={item} onPress={()=>selectRoutine(item)} duration={formatDuration(calculateStretchProgramSeconds(item,movementDurationMap))}/>)}
   <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:showExerciseLibrary}} style={s.libraryToggle} onPress={()=>setShowExerciseLibrary(value=>!value)}><Text style={s.libraryToggleText}>{showExerciseLibrary?'Hide movement library':'Browse movement library · 22'}</Text><Ionicons name={showExerciseLibrary?'chevron-up':'chevron-down'} size={16} color={TEAL}/></TouchableOpacity>
   {showExerciseLibrary&&<><ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filters}>{categories.map(item=><TouchableOpacity key={item} onPress={()=>setCategory(item)} style={[s.filter,category===item&&s.filterActive]}><Text style={[s.filterText,category===item&&s.filterTextActive]}>{item}</Text></TouchableOpacity>)}</ScrollView>{visible.map(item=><TouchableOpacity key={item.id} accessibilityRole="button" accessibilityLabel={`${item.displayName??item.name}, ${item.category}, ${formatDuration(item.durationSeconds)} demonstration`} style={s.exercise} onPress={()=>{const generation=++mediaGeneration.current;readyMediaGeneration.current=-1;const isCurrent=()=>generation===mediaGeneration.current;diagnostic('exercise.preview.select',{movementId:item.id,videoSourceId:item.file});setMovement(item);setMediaPlaying(false);void audioQueue.current(isCurrent,async()=>{await videoRef.current.replaceAsync(stretchVideoSources[item.file]);if(!isCurrent())return;const ready=await waitForStretchVideoReady(videoRef.current,isCurrent);diagnostic('exercise.preview.readiness',{movementId:item.id,videoSourceId:item.file,ready,status:videoRef.current.status});if(ready&&isCurrent()){readyMediaGeneration.current=generation;videoRef.current.currentTime=0}}).catch(error=>{diagnostic('exercise.preview.replaceAsync.error',{movementId:item.id,message:String(error)});if(isCurrent())setMediaError(true)})}}><View style={s.exerciseIcon}><Ionicons name="body-outline" size={19} color={TEAL}/></View><View style={{flex:1}}><Text style={s.exerciseTitle}>{item.displayName??item.name}</Text><Text style={s.meta}>{item.category} · {formatDuration(item.durationSeconds)} demonstration</Text></View><Ionicons name="play-circle-outline" size={24} color={TEAL}/></TouchableOpacity>)}</>}
   <Text style={s.section}>Your progress</Text>{historyError?<Text style={s.meta}>Saved progress could not be read. Existing records were preserved.</Text>:history.length?history.slice(0,5).map((item,i)=><Text key={`${item.routineId}-${item.completedAt}-${i}`} style={s.history}>{item.title} · {new Date(item.completedAt).toLocaleDateString()}</Text>):<Text style={s.meta}>Completed routines will appear here on this device.</Text>}
  </>}
  <Text style={s.footer}>Move gently and stay within a comfortable range.</Text>
 </ScrollView></SafeAreaView>
}
function RoutineCard({item,onPress,duration}:{item:typeof STRETCH_ROUTINES[number];onPress:()=>void;duration:string}){return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.title}, ${item.level}, ${duration}, ${item.segmentCount} segments`} onPress={onPress} style={s.routine}><View style={s.routineArtwork}><Image source={programArtwork} style={s.routineImage} resizeMode="contain"/><View style={s.routinePlay}><Ionicons name="play" size={11} color="#fff"/></View></View><View style={s.routineCopy}><Text style={s.routineTitle}>{item.title}</Text><Text style={s.meta}>{item.category} · {duration} · {item.segmentCount} segments</Text></View><Ionicons name="chevron-forward" size={17} color="#75603b"/></TouchableOpacity>}
function Button({title,icon,onPress,primary=false,disabled=false}:{title:string;icon:any;onPress:()=>void;primary?:boolean;disabled?:boolean}){return <TouchableOpacity accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[s.button,primary&&s.buttonPrimary,disabled&&{opacity:.45}]}><Ionicons name={icon} size={16} color={primary?'#fff':TEAL}/><Text style={[s.buttonText,primary&&{color:'#fff'}]}>{title}</Text></TouchableOpacity>}
function IconButton({title,icon,onPress,primary=false,disabled=false}:{title:string;icon:any;onPress:()=>void;primary?:boolean;disabled?:boolean}){return <TouchableOpacity accessibilityRole="button" accessibilityLabel={title} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[s.iconButton,primary&&s.iconButtonPrimary,disabled&&{opacity:.42}]}><Ionicons name={icon} size={18} color={primary?'#fff':TEAL}/></TouchableOpacity>}
const s=StyleSheet.create(premiumStyles({safe:{flex:1,backgroundColor:BG},page:{paddingHorizontal:16,paddingTop:8,paddingBottom:30,gap:6},header:{height:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:8},back:{minHeight:44,flexDirection:'row',alignItems:'center',gap:5},backText:{color:TEAL,fontWeight:'700'},brand:{color:TEAL,fontWeight:'900',letterSpacing:2,fontSize:11},eyebrow:{color:TEAL,fontWeight:'900',fontSize:10,letterSpacing:1.5,marginBottom:8},title:{fontFamily:'Georgia',color:INK,fontSize:23,lineHeight:28,fontWeight:'700',flexShrink:1},subtitle:{color:MUTED,fontSize:12,lineHeight:17,marginTop:3,marginBottom:8},section:{fontSize:16,fontWeight:'700',color:INK,marginTop:15,marginBottom:7},levels:{flexDirection:'row',gap:7,marginBottom:8},level:{flex:1,minHeight:42,borderRadius:14,backgroundColor:'#E8EFEB',alignItems:'center',justifyContent:'center'},levelActive:{backgroundColor:TEAL},levelText:{fontWeight:'800',fontSize:12,color:INK},levelTextActive:{color:'#fff'},routine:{backgroundColor:'#fff',borderWidth:1,borderColor:'#E5ECE7',borderRadius:15,padding:7,marginBottom:7,flexDirection:'row',alignItems:'center',gap:9,minHeight:76},routineArtwork:{width:62,height:62,flexShrink:0,borderRadius:11,backgroundColor:'#E8F2ED',overflow:'hidden',alignItems:'center',justifyContent:'center'},routineImage:{width:'100%',height:'100%',borderRadius:10,backgroundColor:'#E8F2ED'},routinePlay:{position:'absolute',right:3,bottom:3,width:21,height:21,borderRadius:11,backgroundColor:'rgba(18,61,50,.9)',alignItems:'center',justifyContent:'center'},routineCopy:{flex:1,minWidth:0,gap:2},routineTitle:{color:INK,fontSize:13,lineHeight:17,fontWeight:'700'},meta:{color:MUTED,fontSize:11,lineHeight:16,marginTop:4},filters:{flexGrow:0,marginBottom:10},filter:{paddingVertical:9,paddingHorizontal:14,borderRadius:20,backgroundColor:'#E8EFEB',marginRight:7,minHeight:40,justifyContent:'center'},filterActive:{backgroundColor:TEAL},filterText:{fontSize:11,fontWeight:'700',color:INK},filterTextActive:{color:'#fff'},exercise:{backgroundColor:'#fff',padding:10,borderRadius:15,borderWidth:1,borderColor:'#E8ECE9',marginBottom:8,minHeight:68,flexDirection:'row',alignItems:'center',gap:10},exerciseIcon:{width:40,height:40,borderRadius:12,backgroundColor:'#E8F2ED',alignItems:'center',justifyContent:'center'},exerciseTitle:{color:INK,fontSize:13,fontWeight:'700'},videoFrame:{width:'100%',aspectRatio:4/3,backgroundColor:'#142321',borderRadius:17,overflow:'hidden',justifyContent:'center'},video:{width:'100%',height:'100%'},transitionFrame:{backgroundColor:'#000'},completeFrame:{backgroundColor:TEAL},transitionContent:{flex:1,minHeight:270,alignItems:'center',justifyContent:'center',padding:18},transitionEyebrow:{fontWeight:'900',letterSpacing:1.5,fontSize:10,color:'#A8DDD3'},transitionTitle:{fontSize:23,fontWeight:'900',color:'#fff',textAlign:'center',marginVertical:8},transitionSubtitle:{color:'#fff',textAlign:'center',fontSize:13,marginBottom:14},nextImage:{width:120,height:90,borderRadius:14,marginVertical:5},countdown:{color:'#fff',fontSize:14,marginVertical:8,fontWeight:'800'},timerCard:{marginTop:13,backgroundColor:'#E7F0EB',borderRadius:18,padding:16,alignItems:'center'},timerLabel:{fontSize:9,letterSpacing:1.5,fontWeight:'900',color:TEAL},timer:{fontSize:32,fontWeight:'800',color:INK,marginVertical:3,fontVariant:['tabular-nums']},instruction:{fontSize:12,color:INK,lineHeight:18,textAlign:'center',marginTop:8},audioCard:{marginTop:10,padding:13,borderRadius:16,backgroundColor:'#fff',borderWidth:1,borderColor:'#E5ECE7'},audioHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},audioTitle:{fontSize:14,fontWeight:'800',color:INK},toggle:{minWidth:56,minHeight:40,alignItems:'center',justifyContent:'center',borderRadius:12,backgroundColor:TEAL},toggleText:{fontSize:11,fontWeight:'900',color:'#fff'},volumeRow:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,marginTop:8},volumeText:{fontWeight:'800',color:INK,minWidth:42,textAlign:'center'},controls:{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:13,justifyContent:'center'},playerControls:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:12,marginTop:7},iconButton:{width:42,height:42,borderRadius:13,borderWidth:1,borderColor:'#D9D2C3',backgroundColor:'#fff',alignItems:'center',justifyContent:'center'},iconButtonPrimary:{width:48,height:46,backgroundColor:TEAL,borderColor:TEAL},libraryToggle:{minHeight:42,marginTop:8,paddingHorizontal:4,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},libraryToggleText:{fontSize:12,fontWeight:'700',color:TEAL},movementSummary:{backgroundColor:'#fff',borderWidth:1,borderColor:'#E5ECE7',borderRadius:13,paddingHorizontal:11,paddingVertical:8,marginTop:8,gap:5},movementRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},summaryLabel:{fontSize:8,color:'#75603B',fontWeight:'700',letterSpacing:.8},summaryMovement:{fontSize:13,lineHeight:17,color:INK,fontWeight:'600'},summaryTime:{fontSize:10,color:MUTED,fontVariant:['tabular-nums']},movementNext:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:'#D8C79F',paddingTop:5,flexDirection:'row',alignItems:'center',gap:8},summaryUpcoming:{flex:1,fontSize:11,lineHeight:15,color:MUTED},progressTrack:{height:4,backgroundColor:'#D9D2C3',borderRadius:3,overflow:'hidden',marginTop:6},progressFill:{height:4,backgroundColor:TEAL},button:{minHeight:42,paddingHorizontal:11,borderRadius:13,borderWidth:1,borderColor:'#DCE7E1',backgroundColor:'#fff',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6},buttonPrimary:{backgroundColor:TEAL,borderColor:TEAL},buttonText:{color:TEAL,fontWeight:'800',fontSize:12},upNext:{marginVertical:13,backgroundColor:'#fff',padding:10,borderRadius:15,flexDirection:'row',alignItems:'center',gap:11},upNextImage:{width:72,height:58,borderRadius:10},upNextTitle:{fontSize:14,fontWeight:'800',color:INK},history:{padding:11,backgroundColor:'#fff',borderRadius:12,marginBottom:7,color:INK,fontSize:12},footer:{textAlign:'center',color:MUTED,fontSize:10,marginTop:26}},{"title":"title","subtitle":"body","back":"back","backText":"backLabel","section":"section","level":"tab","routine":"surface","exercise":"surface","timerCard":"softSurface","audioCard":"surface","upNext":"surface","footer":"caption"}));
