'use strict';
// Session 3 wrapper around injected Expo players. Session 4's approved package stays immutable.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SoulanovaTaiChiNativeExpo=factory();})(typeof globalThis==='undefined'?this:globalThis,function(){
 function monitorVideoReady(player,isCurrent,timeoutMs,expectedUrl,allowInstalledPlayback=false){
  let finish,inspect,loaded=!expectedUrl;
  const ready=new Promise(resolve=>{
   let settled=false,timer;
   const subscriptions=[];
   finish=value=>{
    if(settled)return;
    settled=true;
    clearTimeout(timer);
    subscriptions.forEach(subscription=>subscription.remove());
    resolve(value&&isCurrent());
   };
   inspect=()=>{
    if(!isCurrent())finish(false);
    else if(loaded&&allowInstalledPlayback)finish(true);
    else if(loaded&&player.status==='error')finish(false);
    else if(loaded&&player.status==='readyToPlay')finish(true);
   };
   subscriptions.push(player.addListener('statusChange',inspect));
   if(expectedUrl&&!allowInstalledPlayback)subscriptions.push(player.addListener('sourceLoad',({videoSource})=>{
    if((typeof videoSource==='string'?videoSource:videoSource?.uri)!==expectedUrl)return;
    loaded=true;
    inspect();
   }));
   // AirPlay may delay metadata/track enumeration while the receiver buffers.
   // The native source-change event identifies the item actually installed.
   if(expectedUrl&&allowInstalledPlayback)subscriptions.push(player.addListener('sourceChange',({source})=>{
    if((typeof source==='string'?source:source?.uri)!==expectedUrl)return;
    loaded=true;
    inspect();
   }));
   timer=setTimeout(()=>finish(false),timeoutMs);
   inspect();
  });
  return {ready,cancel:()=>finish(false)};
 }
 function waitForVideoReady(player,isCurrent,timeoutMs=12000){
  return monitorVideoReady(player,isCurrent,timeoutMs).ready;
 }
 function createDrivers({videoPlayer,audioPlayer}){
  let videoQueue=Promise.resolve(),audioQueue=Promise.resolve(),v=0,a=0;
  function enqueue(which,work){const next=(which==='video'?videoQueue:audioQueue).catch(()=>{}).then(work);if(which==='video')videoQueue=next;else audioQueue=next;return next;}
  function audioReady(){if(audioPlayer.currentStatus?.isLoaded)return Promise.resolve();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{listener.remove();reject(Error('AUDIO_LOAD_TIMEOUT'));},12000);const listener=audioPlayer.addListener('playbackStatusUpdate',s=>{if(s.isLoaded){clearTimeout(timer);listener.remove();resolve();}});});}
  let pendingVideo,installedUrl;
  const video={
   getPosition:()=>videoPlayer.currentTime,
   pause:()=>videoPlayer.pause(),
   play:async()=>videoPlayer.play(),
   canResume:url=>installedUrl===url&&videoPlayer.status!=='error'&&videoPlayer.status!=='idle',
   seek:position=>{videoPlayer.currentTime=position;},
   clear(){
    const token=++v;
    installedUrl=undefined;
    pendingVideo?.cancel();
    videoPlayer.pause();
    void enqueue('video',async()=>{if(token===v)await videoPlayer.replaceAsync(null);}).catch(()=>{});
   },
   replace({url,position,muted,isCurrent,allowInstalledPlayback=false}){
    const token=++v;
    pendingVideo?.cancel();
    const active=()=>token===v&&isCurrent();
    return enqueue('video',async()=>{
     if(!active())return;
     installedUrl=undefined;
     videoPlayer.pause();
     if(typeof muted==='boolean')videoPlayer.muted=muted;
     // On iOS replaceAsync can return before AVPlayer installs the new item.
     const loading=monitorVideoReady(videoPlayer,active,20000,url,allowInstalledPlayback);
     pendingVideo=loading;
     try{
      await Promise.all([
       videoPlayer.replaceAsync({uri:url,useCaching:false}),
       loading.ready.then(ready=>{if(!ready&&active())throw Error('VIDEO_NOT_READY');}),
      ]);
      if(active()){
       installedUrl=url;
       if(position>0)videoPlayer.currentTime=position;
      }
     }finally{
      loading.cancel();
      if(pendingVideo===loading)pendingVideo=undefined;
     }
    });
   },
  };
  const audio={getPosition:()=>audioPlayer.currentTime,pause:()=>audioPlayer.pause(),play:async()=>audioPlayer.play(),clear(){const token=++a;audioPlayer.pause();void enqueue('audio',async()=>{if(token===a)audioPlayer.replace(null);}).catch(()=>{});},replace({url,position,isCurrent}){const token=++a;return enqueue('audio',async()=>{if(token!==a||!isCurrent())return;audioPlayer.pause();audioPlayer.replace({uri:url});await audioReady();if(token!==a||!isCurrent())return;await audioPlayer.seekTo(position);});}};
  return {video,audio};
 }
 function bindEvents({playback,videoPlayer,audioPlayer,singleTrack=false,onError=()=>{},isRecoverySuppressed=()=>false}){
  let finished=false,recoveryPending=false,recoveryTimer=null;
  let endHandled=false,sourcePlayed=false,startupRetried=false;
  videoPlayer.timeUpdateEventInterval=.2;
  const safe=fn=>(...args)=>{try{Promise.resolve(fn(...args)).catch(()=>onError());}catch{onError();}};
  const resumeVideo=()=>{try{const result=videoPlayer.play();if(result&&typeof result.catch==='function')result.catch(()=>onError());}catch{onError();}};
  const clearRecovery=()=>{recoveryPending=false;if(recoveryTimer)clearTimeout(recoveryTimer);recoveryTimer=null;};
  const active=()=>{const state=playback.getSnapshot?.();return !isRecoverySuppressed()&&!!state&&!state.paused&&!state.preparing&&state.role!=='idle'&&state.role!=='complete';};
  const recoverNewSource=()=>{
   // The replacement item can be installed before AVPlayer is ready. Its
   // first play() may then have no effect. Reapply the user's play intent
   // once the same item is ready, without restarting a clip that has played.
   if(!singleTrack||endHandled||sourcePlayed||!active()||videoPlayer.status!=='readyToPlay')return;
   if(videoPlayer.playing){sourcePlayed=true;return;}
   if(startupRetried||recoveryTimer)return;
   recoveryTimer=setTimeout(()=>{
    recoveryTimer=null;
    if(active()&&!endHandled&&!sourcePlayed&&!startupRetried&&videoPlayer.status==='readyToPlay'&&!videoPlayer.playing){
     startupRetried=true;
     resumeVideo();
    }
   },150);
  };
  const subscriptions=[
   videoPlayer.addListener('timeUpdate',safe(e=>{
    if(singleTrack&&active()&&e.currentTime>.2&&Math.abs(videoPlayer.currentTime-e.currentTime)<.5)sourcePlayed=true;
    return playback.videoTime(e.currentTime);
   })),
   videoPlayer.addListener('playToEnd',safe(()=>{
    clearRecovery();
    if(!singleTrack)return playback.videoTime(videoPlayer.currentTime);
    if(endHandled||!active())return;
    endHandled=true;
    return playback.videoEnded();
   })),
   videoPlayer.addListener('statusChange',safe(event=>{
    if(event.status==='error'){const shouldPause=active();clearRecovery();if(shouldPause){playback.pause();onError();}return;}
    if(!active()){clearRecovery();return;}
    if(event.status==='loading'&&active())recoveryPending=true;
    if(event.status==='readyToPlay'&&recoveryPending&&active()){
     recoveryPending=false;
     if(recoveryTimer)clearTimeout(recoveryTimer);
     recoveryTimer=setTimeout(()=>{recoveryTimer=null;if(active()&&!videoPlayer.playing)resumeVideo();},150);
    }else if(event.status==='readyToPlay')recoverNewSource();
   })),
   videoPlayer.addListener('playingChange',safe(event=>{
    if(event.isPlaying){if(singleTrack&&active()&&videoPlayer.status==='readyToPlay')sourcePlayed=true;clearRecovery();return;}
    if(!active()){clearRecovery();return;}
    // AVPlayer reports a stopped rate at the natural end. In single-track
    // playback, only explicit buffering or its native end event should act.
    if(!singleTrack&&active()&&videoPlayer.status==='readyToPlay'){
     if(recoveryTimer)clearTimeout(recoveryTimer);
     recoveryTimer=setTimeout(()=>{recoveryTimer=null;if(active()&&videoPlayer.status==='readyToPlay'&&!videoPlayer.playing)resumeVideo();},150);
    }
   }))
  ];
  if(singleTrack)subscriptions.push(videoPlayer.addListener('sourceChange',()=>{endHandled=false;sourcePlayed=false;startupRetried=false;clearRecovery();}));
  else subscriptions.push(audioPlayer.addListener('playbackStatusUpdate',safe(e=>{playback.audioTime(e.currentTime);if(e.didJustFinish&&!finished){finished=true;return playback.audioEnded();}if(!e.didJustFinish)finished=false;})));
  const timer=setInterval(safe(()=>{recoverNewSource();return playback.renew();}),1000);
  return ()=>{clearInterval(timer);clearRecovery();subscriptions.forEach(s=>s.remove());playback.stop();};
 }
 return {createDrivers,bindEvents,waitForVideoReady};
});
