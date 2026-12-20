import {ProgramHeader} from './PlatformBuildInfo';
/* eslint react-hooks/immutability: "off" -- Existing Expo native players expose imperative controls; used only in effects/events. */
import { premiumStyles } from './design/styles';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AppState, Image, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer, VideoView} from 'expo-video';
import {useAudioPlayer} from 'expo-audio';
import {PlaybackProgress, ProgramPlaybackControls} from './ProgramPlaybackControls';
import VideoOutputControls from './VideoOutputControls';
import {createAutoStartPlayback as createPlayback} from './taiChi/autoStart';
import {airPlayV2Endpoint} from './taiChi/mediaEndpoint';
import type {NarratedAssets} from './taiChi/nativeMemberPlayback';
import airplayAssets from './taiChi/airplayAssets.json';
import type {NativePlayback,PlaybackState} from './vendor/session4-tai-chi/app/tai-chi-v2/native-playback';
import {TaiChiCatalogV2} from './vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-contract';
import rawCatalog from './vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-workout-catalog-v2.json';
import lessons from './vendor/session4-tai-chi/app/tai-chi-v2/individual-lessons-v1.json';
import {posters} from './vendor/session4-tai-chi/packages/tai-chi-mobile/approved-posters';
// Driver modules deliberately import no SDK singletons or DOM.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {createDrivers, bindEvents} = require('./taiChi/nativeExpoDrivers.js');
const catalog = rawCatalog as unknown as TaiChiCatalogV2;
type Auth = {getSession():Promise<{data:{session:{access_token:string;user:{id:string}}|null};error?:unknown}>;getUser():Promise<{data:{user:{id:string}|null};error?:unknown}>;onAuthStateChange(callback:(event:string,session?:{user?:{id?:string}}|null)=>void):{data:{subscription:{unsubscribe():void}}}};
export interface TaiChiMemberScreenProps {onBack:()=>void;onSignIn?:()=>void;memberId:string|null;auth:Auth;mediaEndpoint:string|null;onComplete?:(result:{memberId:string;workoutId:string;complete:boolean;completedMovements:number})=>void}


const initial:PlaybackState={workoutId:null,role:'idle',index:-1,paused:true,preparing:false,position:0,audioPosition:0,completedMovements:0,movementCount:0,error:null};
export default function TaiChiMemberScreen({onBack,onSignIn,memberId,auth,mediaEndpoint,onComplete}:TaiChiMemberScreenProps){
 const singleTrack=mediaEndpoint===airPlayV2Endpoint;
 const video=useVideoPlayer(null,p=>{
  p.muted=!singleTrack;
  p.loop=false;
  if(singleTrack)p.volume=.85;
  p.timeUpdateEventInterval=.2;
  if(Platform.OS==='ios'){
   p.allowsExternalPlayback=true;
   // Keep iOS's nonmixable playback session active for AirPlay.
   p.audioMixingMode='doNotMix';
  }
 });
 // Retain the shared audio session between consecutive narration clips so
 // advancing a movement does not disconnect the selected video receiver.
 const audio=useAudioPlayer(null,{downloadFirst:false,keepAudioSessionActive:!singleTrack&&Platform.OS==='ios',allowsExternalPlayback:false});
 const [state,setState]=useState(initial),[level,setLevel]=useState('beginner'),[showLessons,setShowLessons]=useState(false),[notice,setNotice]=useState(''),[volume,setVolume]=useState(.85),[muted,setMuted]=useState(false);
 const engine=useRef<NativePlayback|null>(null),member=useRef(memberId),callback=useRef(onComplete),pauseIntent=useRef(false);useEffect(()=>{member.current=memberId;callback.current=onComplete;},[memberId,onComplete]);
 const view=useRef<VideoView>(null);
 const drivers=useMemo(()=>createDrivers({videoPlayer:video,audioPlayer:audio}),[video,audio]);
 useEffect(()=>{
  const playback=createPlayback({catalog,...drivers,narratedAssets:singleTrack?airplayAssets as NarratedAssets:undefined,mediaOrigin:mediaEndpoint?new URL(mediaEndpoint).origin:undefined,getMember:async()=>{const expected=member.current;if(!expected)throw Error('AUTH_REQUIRED');const {data:{session},error}=await auth.getSession();const {data:{user},error:failed}=await auth.getUser();if(error||failed||!session?.access_token||session.user.id!==expected||user?.id!==expected||member.current!==expected)throw Error('AUTH_REQUIRED');return {userId:expected,accessToken:session.access_token};},resolve:async request=>{
   if(!mediaEndpoint)throw Error('MEDIA_UNAVAILABLE');
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),singleTrack?20000:12000);
   try{const response=await fetch(mediaEndpoint,{method:'POST',headers:{authorization:'Bearer '+request.accessToken,'content-type':'application/json'},body:JSON.stringify({assetId:request.assetId,kind:request.kind}),cache:'no-store',redirect:'error',signal:controller.signal});
   if(response.status===401)throw Error('AUTH_REQUIRED');
   if(response.status===403){const failure=await response.json().catch(()=>null);if(failure?.error?.code==='ENTITLEMENT_REQUIRED')throw Error('MEMBERSHIP_REQUIRED');throw Error('MEDIA_UNAVAILABLE');}
   if(response.status===404)throw Error('MEDIA_NOT_FOUND');
   if(response.status===503){const failure=await response.json().catch(()=>null);if(failure?.error?.code==='TAI_CHI_PRIVATE_IMPORT_REQUIRED')throw Error('MEDIA_NOT_READY');throw Error('MEDIA_UNAVAILABLE');}
   if(!response.ok)throw Error('MEDIA_UNAVAILABLE');return await response.json();}finally{clearTimeout(timer);}
  },onState:setState,onComplete:result=>{if(result.memberId===member.current)callback.current?.(result);}});
  engine.current=playback;const unbind=bindEvents({playback,videoPlayer:video,audioPlayer:audio,singleTrack,onError:()=>setNotice('Playback paused. Please try Resume.'),isRecoverySuppressed:()=>pauseIntent.current});
  const authListener=auth.onAuthStateChange((event,next)=>{if(event==='SIGNED_OUT'||next?.user?.id&&next.user.id!==member.current){pauseIntent.current=true;playback.stop();}}).data.subscription;
  const lifecycle=AppState.addEventListener('change',s=>{if(s!=='active'){pauseIntent.current=true;playback.pause();}});
  return()=>{authListener.unsubscribe();lifecycle.remove();unbind();try{playback.stop();}catch{/* Native hook may already be releasing its players. */}engine.current=null;};
 },[auth,mediaEndpoint,drivers,video,audio,singleTrack]);
 useEffect(()=>{engine.current?.stop();},[memberId]);
 useEffect(()=>{if(singleTrack){video.volume=volume;video.muted=muted;}else{audio.volume=volume;audio.muted=muted;}},[audio,video,singleTrack,volume,muted]);
 const invoke=(fn:()=>void|Promise<void>)=>{setNotice('');Promise.resolve().then(fn).catch((error:unknown)=>{const code=error instanceof Error?error.message:'';setNotice(code==='AUTH_REQUIRED'?'Your session expired. Sign in again to continue.':code==='MEMBERSHIP_REQUIRED'?'An active Soulanova membership is required for Tai Chi playback.':code==='MEDIA_NOT_FOUND'?'This workout is not available yet.':code==='MEDIA_NOT_READY'?'Tai Chi video playback is being prepared.':'Tai Chi playback is temporarily unavailable. Please try again.');});};
 const choose=(id:string)=>{if(!mediaEndpoint){setNotice('Tai Chi playback is not configured for this app.');return;}pauseIntent.current=false;invoke(()=>engine.current?.open(id));};
 const togglePlayback=()=>{if(state.paused){pauseIntent.current=false;invoke(()=>engine.current?.resume());}else{pauseIntent.current=true;engine.current?.pause();}};
 const workout=catalog.workouts.find(w=>w.workoutId===state.workoutId),lesson=lessons.lessons.find(l=>l.lessonId===state.workoutId);
 const title=workout?.title||lesson?.movementName||'Tai Chi';
 const count=workout?.segments.length||(lesson?1:0),bow=catalog.assetRegistry['tai-chi-opening-closing-bow'].durationSeconds,total=bow*2+count*120;
 const movementOffset=singleTrack?0:6.333333;
 const elapsed=state.role==='complete'?total:state.role==='movement'?bow+state.index*120+Math.max(0,state.position-movementOffset):state.role==='closing'?bow+count*120+state.position:state.position;
 const currentMovement=state.role==='movement'?(workout?.segments[state.index]?.movementName??lesson?.movementName??'Practice'):state.role==='complete'?'Workout complete':state.role==='closing'?'Closing bow':'Opening bow';
 const upcomingMovement=state.role==='opening'?workout?.segments[0]?.movementName:state.role==='movement'?workout?.segments[state.index+1]?.movementName:undefined;

 if(!memberId)return <SafeAreaView style={styles.safe}><View style={styles.authPrompt}><ProgramHeader onBack={onBack}/><Text accessibilityRole="header" style={styles.title}>Tai Chi is ready when you are.</Text><Text style={styles.text}>Sign in to your Soulanova account for member access to protected workouts.</Text>{onSignIn?<Pressable accessibilityRole="button" accessibilityLabel="Sign in to Soulanova" onPress={onSignIn} style={styles.signInButton}><Text style={styles.buttonText}>Sign in to Soulanova</Text></Pressable>:null}</View></SafeAreaView>;
 return <SafeAreaView style={styles.safe}><View style={{paddingHorizontal:16}}><ProgramHeader backLabel={state.workoutId?'Workouts':'Programs'} onBack={()=>{if(state.workoutId){pauseIntent.current=false;engine.current?.stop();}else onBack();}}/></View>
      <ScrollView contentContainerStyle={styles.page}>
  {state.workoutId?<>
   <View style={styles.playerTitle}><Text accessibilityRole="header" style={styles.playerHeading}>{title}</Text><Text style={styles.playerEyebrow}>{state.role==='movement'?`${state.index+1} / ${state.movementCount}`:state.role==='complete'?'COMPLETE':state.role==='closing'?'CLOSING BOW':'OPENING BOW'}</Text></View>
   <View testID="tai-chi-video-player" style={styles.video}><VideoView ref={view} player={video} style={styles.fill} contentFit="contain" nativeControls={false}/></View>
   <PlaybackProgress current={currentMovement} upcoming={upcomingMovement} elapsed={elapsed} total={total} label={state.role==='movement'?'NOW PLAYING':'SESSION'}/>
   <ProgramPlaybackControls playing={!state.paused} onToggle={togglePlayback} disabled={state.preparing||state.role==='complete'}
    previous={{onPress:()=>invoke(()=>engine.current?.previous()),disabled:state.role!=='movement'||state.index<=0}}
    next={{onPress:()=>invoke(()=>engine.current?.next()),disabled:state.role==='closing'}}
    onSeek={state.role==='movement'?seconds=>invoke(()=>engine.current?.seek(Math.max(0,Math.min(119,state.position-movementOffset+seconds)))):undefined}
    audio={{label:'narration',muted,volume,toggle:()=>setMuted(value=>!value),setVolume}}
    onFullScreen={()=>invoke(()=>view.current?.enterFullscreen())}/>
   <VideoOutputControls player={video}/>
  </>:<>
   <View testID="approved-program-photo-hero" style={styles.hero}>
    <Image source={posters['tc-beg-01']} accessibilityLabel="Approved Tai Chi workout" style={styles.heroImage} resizeMode="cover"/>
    <View pointerEvents="none" style={styles.heroShade}/>
    <View style={styles.heroCopy}><Text style={styles.heroEyebrow}>SOULANOVA · TAI CHI</Text><Text accessibilityRole="header" style={styles.heroTitle}>Find your Tai Chi flow</Text><Text style={styles.heroDescription}>60 guided workouts</Text></View>
   </View>
   <View style={styles.levelTabs}>{['beginner','intermediate','advanced'].map(l=><Pressable key={l} accessibilityRole="button" accessibilityState={{selected:!showLessons&&level===l}} style={[styles.tab,!showLessons&&level===l&&styles.selected]} onPress={()=>{setShowLessons(false);setLevel(l);}}><Text style={styles.tabText}>{l[0].toUpperCase()+l.slice(1)}</Text></Pressable>)}</View>
   <Pressable accessibilityRole="button" accessibilityState={{selected:showLessons}} style={styles.lessonsLink} onPress={()=>setShowLessons(true)}><Text style={styles.lessonsLinkText}>{showLessons?'Individual lessons':'Browse individual lessons'} <Text style={styles.lessonCount}>· 41</Text></Text><Ionicons name="chevron-forward" size={16} color="#75603b"/></Pressable>
   {showLessons?lessons.lessons.map(l=><Pressable key={l.lessonId} accessibilityRole="button" accessibilityLabel={`Play ${l.movementName}`} style={styles.lesson} onPress={()=>{if(mediaEndpoint){pauseIntent.current=false;invoke(()=>engine.current?.openLesson(l));}else setNotice('Tai Chi playback is not configured for this app.');}}><View style={styles.lessonIcon}><Ionicons name="body-outline" size={20} color="#173e30"/></View><View style={styles.lessonCopy}><Text numberOfLines={1} style={styles.lessonTitle}>{l.movementName}</Text><Text style={styles.lessonMeta}>2 min · Benjamin</Text></View><Ionicons name="chevron-forward" size={17} color="#75603b"/></Pressable>):catalog.workouts.filter(w=>w.level===level).map(w=><Pressable key={w.workoutId} accessibilityRole="button" accessibilityLabel={`Start ${w.title}`} style={styles.card} onPress={()=>choose(w.workoutId)}><View style={styles.thumbWrap}><Image source={posters[w.workoutId]} style={styles.poster} accessibilityLabel={`Tai Chi ${w.title}`} resizeMode="cover"/><View style={styles.thumbPlay}><Ionicons name="play" size={14} color="#fff"/></View></View><View style={styles.copy}><Text style={styles.workoutTitle} numberOfLines={2}>{w.title}</Text><Text style={styles.text}>{String(w.number).padStart(2,'0')} · {w.movementCount} movements · {Math.round(w.estimatedDurationSeconds/60)} min</Text><Ionicons name="chevron-forward" size={16} color="#75603b" style={styles.cardChevron}/></View></Pressable>)}
  </>}
  <Text accessibilityLiveRegion="polite" style={styles.notice}>{state.preparing?'Preparing protected playback…':state.error==='AUTH_REQUIRED'?'Your session expired. Sign in again to continue.':state.error==='MEMBERSHIP_REQUIRED'?'An active Soulanova membership is required for Tai Chi playback.':state.error==='MEDIA_NOT_FOUND'?'This workout is not available yet.':state.error==='MEDIA_NOT_READY'?'Tai Chi video playback is being prepared.':state.error?'Tai Chi playback is temporarily unavailable. Please try again.':notice}</Text>
 </ScrollView></SafeAreaView>;
}
const styles=StyleSheet.create(premiumStyles({
 safe:{flex:1,backgroundColor:'#f8f6ef'},authPrompt:{flex:1,paddingHorizontal:22,paddingTop:26,gap:14},signInButton:{alignSelf:'flex-start',minHeight:46,paddingHorizontal:18,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:'#173e30'},page:{paddingHorizontal:16,paddingTop:8,gap:8,paddingBottom:20},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'},brand:{color:'#75603b',fontSize:9,fontWeight:'700',letterSpacing:1},
 hero:{height:142,borderRadius:18,overflow:'hidden',position:'relative',backgroundColor:'#173e30',marginBottom:2},heroImage:{position:'absolute',top:0,right:0,bottom:0,left:0,width:'100%',height:'100%'},heroShade:{position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:'rgba(13,35,28,.46)'},heroCopy:{position:'absolute',left:14,right:14,bottom:12,gap:3},heroEyebrow:{fontSize:9,lineHeight:13,letterSpacing:1.2,fontWeight:'700',color:'#f2e4bf'},heroTitle:{fontFamily:'Georgia',fontSize:21,lineHeight:25,color:'#fff'},heroDescription:{fontSize:11,lineHeight:15,color:'#f3f0e7'},
 title:{fontFamily:'Georgia',color:'#173e30',fontSize:24,lineHeight:29},heading:{fontSize:14,lineHeight:19,fontWeight:'600',color:'#173e30',flexShrink:1},text:{color:'#52685D',fontSize:11,lineHeight:15},button:{backgroundColor:'#173e30',minHeight:40,minWidth:44,paddingHorizontal:12,paddingVertical:8,borderRadius:11,justifyContent:'center'},buttonText:{color:'#fff',fontSize:12,fontWeight:'600'},disabled:{opacity:.42},controls:{flexDirection:'row',gap:8,alignItems:'center',flexWrap:'wrap'},
 levelTabs:{flexDirection:'row',gap:7},tab:{flex:1,borderWidth:1,borderColor:'#d9d2c3',minHeight:44,paddingHorizontal:6,alignItems:'center',justifyContent:'center',borderRadius:11},tabText:{fontSize:11,color:'#304638',fontWeight:'600',textTransform:'capitalize'},selected:{backgroundColor:'#e3eadc',borderColor:'#8a7345'},lessonsLink:{minHeight:36,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:4},lessonsLinkText:{fontSize:12,fontWeight:'600',color:'#173e30'},lessonCount:{color:'#75603b',fontWeight:'400'},
 card:{height:90,minHeight:90,backgroundColor:'#fff',borderWidth:1,borderColor:'#e4ddcf',borderRadius:14,overflow:'hidden',flexDirection:'row',marginBottom:1},thumbWrap:{width:104,height:88,position:'relative',backgroundColor:'#e6e0d2'},poster:{width:'100%',height:'100%'},thumbPlay:{position:'absolute',right:7,bottom:7,width:26,height:26,borderRadius:13,backgroundColor:'rgba(18,61,50,.9)',alignItems:'center',justifyContent:'center'},copy:{flex:1,justifyContent:'center',paddingHorizontal:11,paddingVertical:7,paddingRight:32,gap:3},workoutTitle:{fontFamily:'Georgia',fontSize:15,lineHeight:18,color:'#173e30',fontWeight:'500'},cardChevron:{position:'absolute',right:9,top:'50%'},
 lesson:{backgroundColor:'#fff',borderWidth:1,borderColor:'#e4ddcf',borderRadius:13,paddingHorizontal:9,paddingVertical:7,gap:9,minHeight:64,flexDirection:'row',alignItems:'center'},lessonIcon:{width:42,height:42,borderRadius:13,backgroundColor:'#e7eddf',alignItems:'center',justifyContent:'center'},lessonCopy:{flex:1,gap:3},lessonTitle:{fontFamily:'Georgia',fontSize:14,color:'#173e30'},lessonMeta:{fontSize:10,color:'#52685D'},
 playerTitle:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:8},playerHeading:{flex:1,minWidth:0,fontFamily:'Georgia',color:'#173e30',fontSize:19,lineHeight:23,fontWeight:'500'},playerEyebrow:{color:'#75603b',fontSize:9,fontWeight:'700',letterSpacing:.7,paddingTop:5},video:{width:'100%',aspectRatio:16/9,backgroundColor:'#0d1712',borderRadius:14,overflow:'hidden'},fill:{flex:1},
 movementSummary:{borderWidth:1,borderColor:'#e6ddca',borderRadius:13,backgroundColor:'#fff',paddingHorizontal:11,paddingVertical:8,gap:5},movementNow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},movementCopy:{flex:1,gap:2},movementLabel:{fontSize:8,lineHeight:11,fontWeight:'700',letterSpacing:1,color:'#806c45'},movementNext:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:'#d8c79f',paddingTop:5,flexDirection:'row',alignItems:'center',gap:8},nextLabel:{fontSize:8,lineHeight:11,fontWeight:'700',letterSpacing:.8,color:'#806c45'},nextTitle:{flex:1,fontSize:11,lineHeight:15,color:'#43574d'},time:{fontVariant:['tabular-nums'],fontSize:11,color:'#173e30',fontWeight:'600'},timeMuted:{color:'#71827B',fontWeight:'400'},track:{height:4,backgroundColor:'#d9d2c3',borderRadius:3,overflow:'hidden'},fillBar:{height:4,backgroundColor:'#173e30'},
notice:{color:'#5c513c',fontSize:11,lineHeight:15}
},{card:'surface',lesson:'surface',button:'primary',tab:'tab'}));
