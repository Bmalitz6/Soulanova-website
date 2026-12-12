'use strict';
// Session 3 wrapper around injected Expo players. Session 4's approved package stays immutable.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SoulanovaTaiChiNativeExpo=factory();})(typeof globalThis==='undefined'?this:globalThis,function(){
 function waitForVideoReady(player,isCurrent,timeoutMs=12000){
  if(!isCurrent()||player.status==='error')return Promise.resolve(false);
  if(player.status==='readyToPlay')return Promise.resolve(true);
  return new Promise(resolve=>{
   let settled=false,timer,subscription;
   const finish=ready=>{if(settled)return;settled=true;if(timer)clearTimeout(timer);subscription?.remove();resolve(ready&&isCurrent());};
   subscription=player.addListener('statusChange',event=>{
    if(!isCurrent()||event.status==='error')finish(false);
    else if(event.status==='readyToPlay')finish(true);
   });
   timer=setTimeout(()=>finish(false),timeoutMs);
   // Close the race between the first status read and listener registration.
   if(!isCurrent()||player.status==='error')finish(false);
   else if(player.status==='readyToPlay')finish(true);
  });
 }
 function createDrivers({videoPlayer,audioPlayer}){
  let videoQueue=Promise.resolve(),audioQueue=Promise.resolve(),v=0,a=0;
  function enqueue(which,work){const next=(which==='video'?videoQueue:audioQueue).catch(()=>{}).then(work);if(which==='video')videoQueue=next;else audioQueue=next;return next;}
  function audioReady(){if(audioPlayer.currentStatus?.isLoaded)return Promise.resolve();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{listener.remove();reject(Error('AUDIO_LOAD_TIMEOUT'));},12000);const listener=audioPlayer.addListener('playbackStatusUpdate',s=>{if(s.isLoaded){clearTimeout(timer);listener.remove();resolve();}});});}
  const video={getPosition:()=>videoPlayer.currentTime,pause:()=>videoPlayer.pause(),play:async()=>videoPlayer.play(),clear(){const token=++v;videoPlayer.pause();void enqueue('video',async()=>{if(token===v)await videoPlayer.replaceAsync(null);}).catch(()=>{});},replace({url,position,muted,isCurrent}){const token=++v;return enqueue('video',async()=>{if(token!==v||!isCurrent())return;videoPlayer.pause();await videoPlayer.replaceAsync({uri:url,useCaching:false});if(token!==v||!isCurrent())return;const ready=await waitForVideoReady(videoPlayer,()=>token===v&&isCurrent());if(!ready){if(token===v&&isCurrent())throw Error('VIDEO_NOT_READY');return;}if(token!==v||!isCurrent())return;videoPlayer.muted=muted;videoPlayer.currentTime=position;});}};
  const audio={getPosition:()=>audioPlayer.currentTime,pause:()=>audioPlayer.pause(),play:async()=>audioPlayer.play(),clear(){const token=++a;audioPlayer.pause();void enqueue('audio',async()=>{if(token===a)audioPlayer.replace(null);}).catch(()=>{});},replace({url,position,isCurrent}){const token=++a;return enqueue('audio',async()=>{if(token!==a||!isCurrent())return;audioPlayer.pause();audioPlayer.replace({uri:url});await audioReady();if(token!==a||!isCurrent())return;await audioPlayer.seekTo(position);});}};
  return {video,audio};
 }
 function bindEvents({playback,videoPlayer,audioPlayer,onError=()=>{},isRecoverySuppressed=()=>false}){
  let finished=false,recoveryPending=false,recoveryTimer=null;
  videoPlayer.timeUpdateEventInterval=.2;
  const safe=fn=>(...args)=>{try{Promise.resolve(fn(...args)).catch(()=>onError());}catch{onError();}};
  const resumeVideo=()=>{try{const result=videoPlayer.play();if(result&&typeof result.catch==='function')result.catch(()=>onError());}catch{onError();}};
  const clearRecovery=()=>{recoveryPending=false;if(recoveryTimer)clearTimeout(recoveryTimer);recoveryTimer=null;};
  const active=()=>{const state=playback.getSnapshot?.();return !isRecoverySuppressed()&&!!state&&!state.paused&&!state.preparing&&state.role!=='idle'&&state.role!=='complete';};
  const subscriptions=[
   videoPlayer.addListener('timeUpdate',safe(e=>playback.videoTime(e.currentTime))),
   videoPlayer.addListener('playToEnd',safe(()=>playback.videoTime(videoPlayer.currentTime))),
   videoPlayer.addListener('statusChange',safe(event=>{
    if(event.status==='error'){const shouldPause=active();clearRecovery();if(shouldPause){playback.pause();onError();}return;}
    if(!active()){clearRecovery();return;}
    if(event.status==='loading'&&active())recoveryPending=true;
    if(event.status==='readyToPlay'&&recoveryPending&&active()){
     recoveryPending=false;
     if(recoveryTimer)clearTimeout(recoveryTimer);
     recoveryTimer=setTimeout(()=>{recoveryTimer=null;if(active()&&!videoPlayer.playing)resumeVideo();},150);
    }
   })),
   videoPlayer.addListener('playingChange',safe(event=>{
    if(event.isPlaying){clearRecovery();return;}
    if(!active()){clearRecovery();return;}
    if(active()&&videoPlayer.status==='readyToPlay'){
     if(recoveryTimer)clearTimeout(recoveryTimer);
     recoveryTimer=setTimeout(()=>{recoveryTimer=null;if(active()&&videoPlayer.status==='readyToPlay'&&!videoPlayer.playing)resumeVideo();},150);
    }
   })),
   audioPlayer.addListener('playbackStatusUpdate',safe(e=>{playback.audioTime(e.currentTime);if(e.didJustFinish&&!finished){finished=true;return playback.audioEnded();}if(!e.didJustFinish)finished=false;}))
  ];
  const timer=setInterval(safe(()=>playback.renew()),1000);
  return ()=>{clearInterval(timer);clearRecovery();subscriptions.forEach(s=>s.remove());playback.stop();};
 }
 return {createDrivers,bindEvents,waitForVideoReady};
});
