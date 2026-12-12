'use strict';
// Inject existing expo-video/expo-audio instances. Does not create native players or own Auth.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SoulanovaTaiChiExpo=factory();})(typeof globalThis==='undefined'?this:globalThis,function(){
 function createDrivers({videoPlayer,audioPlayer}){
  let videoQueue=Promise.resolve(),audioQueue=Promise.resolve(),v=0,a=0;
  function enqueue(which,work){const next=(which==='video'?videoQueue:audioQueue).catch(()=>{}).then(work);if(which==='video')videoQueue=next;else audioQueue=next;return next;}
  function audioReady(){if(audioPlayer.currentStatus?.isLoaded)return Promise.resolve();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{listener.remove();reject(Error('AUDIO_LOAD_TIMEOUT'));},12000);const listener=audioPlayer.addListener('playbackStatusUpdate',s=>{if(s.isLoaded){clearTimeout(timer);listener.remove();resolve();}});});}
  const video={getPosition:()=>videoPlayer.currentTime,pause:()=>videoPlayer.pause(),play:async()=>videoPlayer.play(),clear(){const token=++v;videoPlayer.pause();void enqueue('video',async()=>{if(token===v)await videoPlayer.replaceAsync(null);}).catch(()=>{});},replace({url,position,muted,isCurrent}){const token=++v;return enqueue('video',async()=>{if(token!==v||!isCurrent())return;videoPlayer.pause();await videoPlayer.replaceAsync({uri:url,useCaching:false});if(token!==v||!isCurrent())return;videoPlayer.muted=muted;videoPlayer.currentTime=position;});}};
  const audio={getPosition:()=>audioPlayer.currentTime,pause:()=>audioPlayer.pause(),play:async()=>audioPlayer.play(),clear(){const token=++a;audioPlayer.pause();void enqueue('audio',async()=>{if(token===a)audioPlayer.replace(null);}).catch(()=>{});},replace({url,position,isCurrent}){const token=++a;return enqueue('audio',async()=>{if(token!==a||!isCurrent())return;audioPlayer.pause();audioPlayer.replace({uri:url});await audioReady();if(token!==a||!isCurrent())return;await audioPlayer.seekTo(position);});}};
  return {video,audio};
 }
 function bindEvents({playback,videoPlayer,audioPlayer,onError=()=>{}}){
  let finished=false;
  videoPlayer.timeUpdateEventInterval=.2;
  const safe=fn=>(...args)=>{try{Promise.resolve(fn(...args)).catch(()=>onError());}catch{onError();}};
  const subscriptions=[videoPlayer.addListener('timeUpdate',safe(e=>playback.videoTime(e.currentTime))),videoPlayer.addListener('playToEnd',safe(()=>playback.videoTime(videoPlayer.currentTime))),audioPlayer.addListener('playbackStatusUpdate',safe(e=>{playback.audioTime(e.currentTime);if(e.didJustFinish&&!finished){finished=true;return playback.audioEnded();}if(!e.didJustFinish)finished=false;}))];
  const timer=setInterval(safe(()=>playback.renew()),1000);
  return ()=>{clearInterval(timer);subscriptions.forEach(s=>s.remove());playback.stop();};
 }
 return {createDrivers,bindEvents};
});
