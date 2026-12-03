/* eslint react-hooks/immutability: "off" -- Existing Expo native players expose imperative controls; used only in effects/events. */
import { premiumStyles } from './design/styles';
import {ApprovedProgramHero} from './design/ApprovedProgramHero';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AppState, Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useVideoPlayer, VideoView} from 'expo-video';
import {useAudioPlayer} from 'expo-audio';
import {createAutoStartPlayback as createPlayback} from './taiChi/autoStart';
import type {NativePlayback,PlaybackState} from './vendor/session4-tai-chi/app/tai-chi-v2/native-playback';
import {TaiChiCatalogV2} from './vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-contract';
import rawCatalog from './vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-workout-catalog-v2.json';
import lessons from './vendor/session4-tai-chi/app/tai-chi-v2/individual-lessons-v1.json';
import {posters} from './vendor/session4-tai-chi/packages/tai-chi-mobile/approved-posters';
// Driver modules deliberately import no SDK singletons or DOM.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {createDrivers, bindEvents} = require('./vendor/session4-tai-chi/app/tai-chi-v2/native-expo-drivers.js');
const catalog = rawCatalog as unknown as TaiChiCatalogV2;
type Auth = {getSession():Promise<{data:{session:{access_token:string;user:{id:string}}|null};error?:unknown}>;getUser():Promise<{data:{user:{id:string}|null};error?:unknown}>;onAuthStateChange(callback:(event:string,session?:{user?:{id?:string}}|null)=>void):{data:{subscription:{unsubscribe():void}}}};
export interface TaiChiMemberScreenProps {onBack:()=>void;memberId:string|null;auth:Auth;mediaEndpoint:string|null;onComplete?:(result:{memberId:string;workoutId:string;complete:boolean;completedMovements:number})=>void}
function PlaybackButton({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,disabled&&styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;}
const initial:PlaybackState={workoutId:null,role:'idle',index:-1,paused:true,preparing:false,position:0,audioPosition:0,completedMovements:0,movementCount:0,error:null};
export default function TaiChiMemberScreen({onBack,memberId,auth,mediaEndpoint,onComplete}:TaiChiMemberScreenProps){
 const video=useVideoPlayer(null,p=>{p.muted=true;p.timeUpdateEventInterval=.2;});
 const audio=useAudioPlayer(null,{downloadFirst:false});
 const [state,setState]=useState(initial),[level,setLevel]=useState('beginner'),[showLessons,setShowLessons]=useState(false),[notice,setNotice]=useState(''),[volume,setVolume]=useState(.85),[muted,setMuted]=useState(false);
 const engine=useRef<NativePlayback|null>(null),member=useRef(memberId),callback=useRef(onComplete);useEffect(()=>{member.current=memberId;callback.current=onComplete;},[memberId,onComplete]);
 const view=useRef<VideoView>(null);
 const drivers=useMemo(()=>createDrivers({videoPlayer:video,audioPlayer:audio}),[video,audio]);
 useEffect(()=>{
  const playback=createPlayback({catalog,...drivers,getMember:async()=>{const expected=member.current;if(!expected)throw Error('AUTH_REQUIRED');const {data:{session},error}=await auth.getSession();const {data:{user},error:failed}=await auth.getUser();if(error||failed||!session?.access_token||session.user.id!==expected||user?.id!==expected||member.current!==expected)throw Error('AUTH_REQUIRED');return {userId:expected,accessToken:session.access_token};},resolve:async request=>{
   if(!mediaEndpoint)throw Error('MEDIA_UNAVAILABLE');
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
   try{const response=await fetch(mediaEndpoint,{method:'POST',headers:{authorization:'Bearer '+request.accessToken,'content-type':'application/json'},body:JSON.stringify({assetId:request.assetId,kind:request.kind}),cache:'no-store',redirect:'error',signal:controller.signal});
   if(response.status===401)throw Error('AUTH_REQUIRED');
   if(response.status===403){const failure=await response.json().catch(()=>null);if(failure?.error?.code==='ENTITLEMENT_REQUIRED')throw Error('MEMBERSHIP_REQUIRED');throw Error('MEDIA_UNAVAILABLE');}
   if(response.status===404)throw Error('MEDIA_NOT_FOUND');
   if(response.status===503){const failure=await response.json().catch(()=>null);if(failure?.error?.code==='TAI_CHI_PRIVATE_IMPORT_REQUIRED')throw Error('MEDIA_NOT_READY');throw Error('MEDIA_UNAVAILABLE');}
   if(!response.ok)throw Error('MEDIA_UNAVAILABLE');return await response.json();}finally{clearTimeout(timer);}
  },onState:setState,onComplete:result=>{if(result.memberId===member.current)callback.current?.(result);}});
  engine.current=playback;const unbind=bindEvents({playback,videoPlayer:video,audioPlayer:audio,onError:()=>setNotice('Playback paused. Please try Resume.')});
  const authListener=auth.onAuthStateChange((event,next)=>{if(event==='SIGNED_OUT'||next?.user?.id&&next.user.id!==member.current)playback.stop();}).data.subscription;
  const lifecycle=AppState.addEventListener('change',s=>{if(s!=='active')playback.pause();});
  return()=>{authListener.unsubscribe();lifecycle.remove();unbind();try{playback.stop();}catch{/* Native hook may already be releasing its players. */}engine.current=null;};
 },[auth,mediaEndpoint,drivers,video,audio]);
 useEffect(()=>{engine.current?.stop();},[memberId]);
 useEffect(()=>{audio.volume=volume;audio.muted=muted;},[audio,volume,muted]);
 const invoke=(fn:()=>void|Promise<void>)=>{setNotice('');Promise.resolve().then(fn).catch((error:unknown)=>{const code=error instanceof Error?error.message:'';setNotice(code==='AUTH_REQUIRED'?'Your session expired. Sign in again to continue.':code==='MEMBERSHIP_REQUIRED'?'An active Soulanova membership is required for Tai Chi playback.':code==='MEDIA_NOT_FOUND'?'This workout is not available yet.':code==='MEDIA_NOT_READY'?'Tai Chi video playback is being prepared.':'Tai Chi playback is temporarily unavailable. Please try again.');});};
 const choose=(id:string)=>{if(!mediaEndpoint){setNotice('Tai Chi playback is not configured for this app.');return;}invoke(()=>engine.current?.open(id));};
 const workout=catalog.workouts.find(w=>w.workoutId===state.workoutId),lesson=lessons.lessons.find(l=>l.lessonId===state.workoutId);
 const title=workout?.title||lesson?.movementName||'Tai Chi';
 const count=workout?.segments.length||(lesson?1:0),bow=catalog.assetRegistry['tai-chi-opening-closing-bow'].durationSeconds,total=bow*2+count*120;
 const elapsed=state.role==='complete'?total:state.role==='movement'?bow+state.index*120+Math.max(0,state.position-6.333333):state.role==='closing'?bow+count*120+state.position:state.position;
 const clock=(n:number)=>`${Math.floor(Math.max(0,n)/60)}:${String(Math.floor(Math.max(0,n)%60)).padStart(2,'0')}`;

 if(!memberId)return <SafeAreaView style={styles.safe}><PlaybackButton label={'Back'} onPress={onBack}/><Text style={styles.title}>Sign in to enjoy Tai Chi.</Text></SafeAreaView>;
 return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.page}>
  <View style={styles.row}><PlaybackButton label={state.workoutId?'Back to Workouts':'Back'} onPress={()=>{if(state.workoutId)engine.current?.stop();else onBack();}}/><Text style={styles.brand}>SOULANOVA · TAI CHI</Text></View>
  {state.workoutId?<>
   <Text style={styles.title}>{title}</Text><View style={styles.video}><VideoView ref={view} player={video} style={styles.fill} contentFit="contain" nativeControls={false}/></View>
   <View style={styles.row}><Text style={styles.heading}>{state.role==='movement'?`Movement ${state.index+1} of ${state.movementCount}`:state.role==='complete'?(state.completedMovements===state.movementCount?'Workout Complete':'Session finished'):state.role==='closing'?'Closing bow':'Opening bow'}</Text><Text style={styles.text}>{clock(elapsed)} elapsed · {clock(Math.max(0,total-elapsed))} left</Text></View><View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(total?Math.min(100,elapsed/total*100):0)}} style={styles.track}><View style={[styles.fillBar,{width:`${total?Math.min(100,elapsed/total*100):0}%`}]}/></View>
   {state.role==='movement'&&<Text accessibilityLiveRegion="polite" style={styles.heading}>{workout?.segments[state.index]?.movementName??lesson?.movementName??''}</Text>}
   <View style={styles.controls}><PlaybackButton label={'Previous'} onPress={()=>invoke(()=>engine.current?.previous())} disabled={state.preparing||state.role!=='movement'||state.index<=0}/><PlaybackButton label={state.paused?'Start / Resume':'Pause'} onPress={()=>invoke(()=>state.paused?engine.current?.resume():engine.current?.pause())} disabled={state.preparing||state.role==='complete'}/><PlaybackButton label={'Next'} onPress={()=>invoke(()=>engine.current?.next())} disabled={state.preparing||['closing','complete'].includes(state.role)}/><PlaybackButton label={'Full screen'} onPress={()=>invoke(()=>view.current?.enterFullscreen())}/></View>
   <View style={styles.controls}><PlaybackButton label={'−15 sec'} onPress={()=>invoke(()=>engine.current?.seek(Math.max(0,state.position-6.333333-15)))} disabled={state.role!=='movement'}/><PlaybackButton label={'+15 sec'} onPress={()=>invoke(()=>engine.current?.seek(Math.min(119,state.position-6.333333+15)))} disabled={state.role!=='movement'}/><PlaybackButton label={muted?'Narration: Muted':'Narration: On'} onPress={()=>setMuted(v=>!v)}/></View>
   <View style={styles.controls}><PlaybackButton label={'Volume −'} onPress={()=>setVolume(v=>Math.max(0,v-.1))}/><Text style={styles.text}>Narration {Math.round(volume*100)}%</Text><PlaybackButton label={'Volume +'} onPress={()=>setVolume(v=>Math.min(1,v+.1))}/></View>
  </>:<>
   <ApprovedProgramHero image={posters['tc-beg-01']} imageLabel="Approved Tai Chi workout" eyebrow="SOULANOVA · TAI CHI" title="Find your Tai Chi flow" description="60 complete workouts · 41 individual movement lessons"/>
   <View style={styles.controls}>{['beginner','intermediate','advanced'].map(l=><Pressable key={l} accessibilityRole="button" accessibilityState={{selected:!showLessons&&level===l}} style={[styles.tab,!showLessons&&level===l&&styles.selected]} onPress={()=>{setShowLessons(false);setLevel(l);}}><Text style={styles.text}>{l[0].toUpperCase()+l.slice(1)}</Text></Pressable>)}<PlaybackButton label={'Individual lessons'} onPress={()=>setShowLessons(true)}/></View>
   {showLessons?lessons.lessons.map(l=><Pressable key={l.lessonId} accessibilityRole="button" style={styles.lesson} onPress={()=>mediaEndpoint?invoke(()=>engine.current?.openLesson(l)):setNotice('Tai Chi playback is not configured for this app.')}><Text style={styles.heading}>{l.movementName}</Text><Text style={styles.text}>2-minute practice · Benjamin narration</Text></Pressable>):catalog.workouts.filter(w=>w.level===level).map(w=><Pressable key={w.workoutId} accessibilityRole="button" accessibilityLabel={`Start ${w.title}`} style={styles.card} onPress={()=>choose(w.workoutId)}><Image source={posters[w.workoutId]} style={styles.poster} accessibilityLabel={`Tai Chi ${w.title}`}/><View style={styles.copy}><Text style={styles.brand}>WORKOUT {String(w.number).padStart(2,'0')}</Text><Text style={styles.heading}>{w.title}</Text><Text style={styles.text}>{w.movementCount} movements · {Math.round(w.estimatedDurationSeconds/60)} minutes</Text><Text style={styles.start}>Start Workout →</Text></View></Pressable>)}
  </>}
  <Text accessibilityLiveRegion="polite" style={styles.notice}>{state.preparing?'Preparing protected playback…':state.error==='AUTH_REQUIRED'?'Your session expired. Sign in again to continue.':state.error==='MEMBERSHIP_REQUIRED'?'An active Soulanova membership is required for Tai Chi playback.':state.error==='MEDIA_NOT_FOUND'?'This workout is not available yet.':state.error==='MEDIA_NOT_READY'?'Tai Chi video playback is being prepared.':state.error?'Tai Chi playback is temporarily unavailable. Please try again.':notice}</Text>
 </ScrollView></SafeAreaView>;
}
const styles=StyleSheet.create(premiumStyles({safe:{flex:1,backgroundColor:'#f8f6ef'},page:{padding:16,gap:14,paddingBottom:36},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'},brand:{color:'#75603b',fontSize:11,fontWeight:'700',letterSpacing:1},title:{fontFamily:'Georgia',color:'#173e30',fontSize:30,lineHeight:36},heading:{fontSize:18,lineHeight:25,fontWeight:'600',color:'#173e30',flexShrink:1},text:{color:'#304638',fontSize:14,lineHeight:21},button:{backgroundColor:'#173e30',minHeight:44,minWidth:44,paddingHorizontal:14,paddingVertical:12,borderRadius:12,justifyContent:'center'},buttonText:{color:'#fff',fontSize:14,fontWeight:'600'},disabled:{opacity:.45},controls:{flexDirection:'row',gap:8,alignItems:'center',flexWrap:'wrap'},tab:{borderWidth:1,borderColor:'#d9d2c3',minHeight:44,padding:12,borderRadius:12},selected:{backgroundColor:'#e3eadc',borderColor:'#8a7345'},card:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d9d2c3',borderRadius:18,overflow:'hidden'},poster:{width:'100%',aspectRatio:16/9},copy:{padding:16,gap:8},start:{color:'#173e30',fontWeight:'700',fontSize:15,marginTop:6},lesson:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d9d2c3',borderRadius:14,padding:16,gap:6,minHeight:74},video:{width:'100%',aspectRatio:16/9,backgroundColor:'#0d1712',borderRadius:18,overflow:'hidden'},fill:{flex:1},track:{height:5,backgroundColor:'#d9d2c3',borderRadius:3,overflow:'hidden'},fillBar:{height:5,backgroundColor:'#173e30'},notice:{color:'#5c513c',fontSize:14,lineHeight:21}},{card:'surface',lesson:'surface',button:'primary',tab:'tab'}));
