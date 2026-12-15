import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const driversModule=require('../taiChi/nativeExpoDrivers.js');
const {createPlayback}=require('../vendor/session4-tai-chi/app/tai-chi-v2/native-playback.js');
const catalog=JSON.parse(fs.readFileSync(new URL('../vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-workout-catalog-v2.json',import.meta.url),'utf8'));

class FakeVideoPlayer{
 constructor(){this.status='idle';this.currentTime=0;this.timeUpdateEventInterval=0;this.muted=false;this.playing=false;this.listeners=new Map();this.sources=[];this.playCalls=0;}
 addListener(name,listener){const list=this.listeners.get(name)??new Set();list.add(listener);this.listeners.set(name,list);return{remove:()=>list.delete(listener)};}
 emit(name,event={}){for(const listener of this.listeners.get(name)??[])listener(event);}
 async replaceAsync(source){this.sources.push(source);this.currentTime=0;this.status=source?'loading':'idle';this.emit('statusChange',{status:this.status});if(source){await new Promise(resolve=>setTimeout(resolve,4));this.status='readyToPlay';this.emit('statusChange',{status:this.status});this.emit('sourceLoad',{videoSource:source});}}
 pause(){const oldIsPlaying=this.playing;this.playing=false;if(oldIsPlaying)this.emit('playingChange',{isPlaying:false,oldIsPlaying:true});}
 play(){assert.equal(this.status,'readyToPlay','video must not play before native readiness');this.playCalls++;const oldIsPlaying=this.playing;this.playing=true;if(!oldIsPlaying)this.emit('playingChange',{isPlaying:true,oldIsPlaying:false});}
}
class FakeAudioPlayer{
 constructor(){this.currentTime=0;this.currentStatus={isLoaded:false};this.playing=false;this.listeners=new Map();this.sources=[];this.playCalls=0;}
 addListener(name,listener){const list=this.listeners.get(name)??new Set();list.add(listener);this.listeners.set(name,list);return{remove:()=>list.delete(listener)};}
 emit(name,event={}){for(const listener of this.listeners.get(name)??[])listener(event);}
 replace(source){this.sources.push(source);this.currentStatus={isLoaded:!!source};}
 async seekTo(position){this.currentTime=position;}
 pause(){this.playing=false;}
 async play(){this.playing=true;this.playCalls++;}
}

test('protected video replacement waits for readyToPlay before seeking or allowing playback',async()=>{
 const videoPlayer=new FakeVideoPlayer(),audioPlayer=new FakeAudioPlayer(),driver=driversModule.createDrivers({videoPlayer,audioPlayer}).video;
 let current=true;
 const replacement=driver.replace({url:'https://media.invalid/protected',position:6.333333,muted:true,isCurrent:()=>current});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(videoPlayer.status,'loading');
 assert.equal(videoPlayer.currentTime,0);
 assert.equal(videoPlayer.playCalls,0);
 await replacement;
 assert.equal(videoPlayer.currentTime,6.333333);
 assert.equal(videoPlayer.muted,true);
 videoPlayer.play();
 assert.equal(videoPlayer.playCalls,1);
});

test('iOS async replacement cannot start against a ready event from the prior clip',async()=>{
 const videoPlayer=new FakeVideoPlayer(),audioPlayer=new FakeAudioPlayer();
 const {video}=driversModule.createDrivers({videoPlayer,audioPlayer});
 const url='https://media.invalid/opening';
 videoPlayer.status='readyToPlay';
 // replaceAsync resolves before the native item switches.
 videoPlayer.replaceAsync=async()=>{};
 let started=false;
 const start=video.replace({url,position:0,muted:true,isCurrent:()=>true}).then(async()=>{
  started=true;
  await video.play();
 });
 await Promise.resolve();
 videoPlayer.emit('statusChange',{status:'readyToPlay'});
 videoPlayer.emit('sourceLoad',{videoSource:{uri:'https://media.invalid/prior'}});
 await Promise.resolve();
 assert.equal(started,false);
 assert.equal(videoPlayer.playCalls,0);
 videoPlayer.status='loading';
 videoPlayer.emit('sourceLoad',{videoSource:{uri:url}});
 await Promise.resolve();
 assert.equal(started,false,'matching metadata alone cannot start playback');
 videoPlayer.status='readyToPlay';
 videoPlayer.emit('statusChange',{status:'readyToPlay'});
 await start;
 assert.equal(videoPlayer.playCalls,1);
});

test('video readiness fails closed on native error, timeout and stale movement',async()=>{
 const errored=new FakeVideoPlayer();errored.status='error';
 assert.equal(await driversModule.waitForVideoReady(errored,()=>true,8),false);
 const pending=new FakeVideoPlayer();pending.status='loading';
 assert.equal(await driversModule.waitForVideoReady(pending,()=>true,8),false);
 const stalePlayer=new FakeVideoPlayer(),driver=driversModule.createDrivers({videoPlayer:stalePlayer,audioPlayer:new FakeAudioPlayer()}).video;
 let current=true;
 const replacement=driver.replace({url:'https://media.invalid/protected',position:42,muted:true,isCurrent:()=>current});
 await new Promise(resolve=>setTimeout(resolve,0));
 current=false;
 stalePlayer.status='readyToPlay';stalePlayer.emit('statusChange',{status:'readyToPlay'});
 await replacement;
 assert.equal(stalePlayer.currentTime,0);
});

test('an unexpected native stop resumes once ready; native error pauses synchronized playback',async()=>{
 const videoPlayer=new FakeVideoPlayer(),audioPlayer=new FakeAudioPlayer();
 let pauses=0,errors=0;
 const playback={getSnapshot:()=>({paused:false,preparing:false,role:'movement'}),pause:()=>{pauses++;},videoTime(){},audioTime(){},audioEnded(){},renew(){},stop(){}};
 const unbind=driversModule.bindEvents({playback,videoPlayer,audioPlayer,onError:()=>errors++});
 videoPlayer.status='readyToPlay';videoPlayer.playing=false;
 videoPlayer.emit('statusChange',{status:'loading'});
 videoPlayer.status='readyToPlay';videoPlayer.emit('statusChange',{status:'readyToPlay'});
 await new Promise(resolve=>setTimeout(resolve,180));
 assert.equal(videoPlayer.playCalls,1);
 videoPlayer.emit('statusChange',{status:'error'});
 assert.equal(pauses,1);
 assert.equal(errors,1);
 unbind();
});

test('intentional Pause suppresses native auto-recovery until the member explicitly resumes',async()=>{
 const videoPlayer=new FakeVideoPlayer(),audioPlayer=new FakeAudioPlayer();
 let suppressed=false,paused=false;
 const playback={getSnapshot:()=>({paused,preparing:false,role:'movement'}),pause:()=>{paused=true;},videoTime(){},audioTime(){},audioEnded(){},renew(){},stop(){}};
 const unbind=driversModule.bindEvents({playback,videoPlayer,audioPlayer,isRecoverySuppressed:()=>suppressed});
 try{
  videoPlayer.status='readyToPlay';videoPlayer.playing=true;
  suppressed=true;paused=true;videoPlayer.pause();
  videoPlayer.emit('statusChange',{status:'loading'});
  videoPlayer.status='readyToPlay';videoPlayer.emit('statusChange',{status:'readyToPlay'});
  await new Promise(resolve=>setTimeout(resolve,180));
  assert.equal(videoPlayer.playCalls,0,'an intentional pause must never be auto-resumed by delayed native events');
  suppressed=false;paused=false;
  videoPlayer.emit('statusChange',{status:'loading'});
  videoPlayer.status='readyToPlay';videoPlayer.emit('statusChange',{status:'readyToPlay'});
  await new Promise(resolve=>setTimeout(resolve,180));
  assert.equal(videoPlayer.playCalls,1,'unexpected stops may recover again after explicit Resume');
 }finally{unbind();}
});

test('protected workout playback sustains each approved movement window, cue-to-guidance narration and ordered transitions',async()=>{
 const videoPlayer=new FakeVideoPlayer(),audioPlayer=new FakeAudioPlayer(),media=driversModule.createDrivers({videoPlayer,audioPlayer});
 const now=1800000000000;
 const playback=createPlayback({catalog,video:media.video,audio:media.audio,now:()=>now,getMember:async()=>({userId:'SYNTHETIC-MEMBER',accessToken:'SYNTHETIC-NOT-A-TOKEN'}),resolve:async asset=>({url:`https://rhkaerduobytsmezllpe.supabase.co/storage/v1/object/sign/soulanova-paid-media-dev/tai-chi-v2/${asset.assetId}?token=SYNTHETIC`,expiresAt:new Date(now+120000).toISOString(),sha256:asset.sha256})});
 const unbind=driversModule.bindEvents({playback,videoPlayer,audioPlayer});
 try{
  const workout=catalog.workouts[0],opening=catalog.assetRegistry[workout.openingBowAssetId];
  await playback.open(workout.workoutId);
  await playback.resume();
  assert.equal(videoPlayer.playCalls,1);
  assert.equal(audioPlayer.playCalls,0,'opening bow has no narration');
  await playback.videoTime(opening.durationSeconds);
  assert.equal(playback.getSnapshot().role,'movement');
  assert.equal(playback.getSnapshot().index,0);
  assert.equal(videoPlayer.status,'readyToPlay');
  assert.equal(audioPlayer.playCalls,1);
  const movementVideoSourceCount=videoPlayer.sources.length;
  const cue=audioPlayer.sources.at(-1);
  assert.ok(cue.uri.includes(workout.segments[0].narration.openingCueAssetId));
  await playback.audioEnded();
  assert.equal(videoPlayer.sources.length,movementVideoSourceCount,'narration cue transition must not reload or interrupt the movement video');
  assert.ok(audioPlayer.sources.at(-1).uri.includes(workout.segments[0].narration.movementGuidanceAssetId));
  assert.ok(playback.getSnapshot().position>=workout.segments[0].videoWindow.startSeconds);
  for(let index=0;index<workout.segments.length;index++){
   const segment=workout.segments[index];
   assert.equal(playback.getSnapshot().index,index);
   await playback.videoTime(segment.videoWindow.startSeconds+1);
   assert.equal(playback.getSnapshot().index,index,'the movement remains active throughout its approved video window');
   await playback.videoTime(segment.videoWindow.endSeconds);
   assert.equal(videoPlayer.status,'readyToPlay');
   if(index<workout.segments.length-1)assert.equal(playback.getSnapshot().index,index+1,'each completed window advances exactly one movement');
  }
  assert.equal(playback.getSnapshot().role,'closing');
  assert.equal(playback.getSnapshot().completedMovements,workout.segments.length);
  assert.equal(cue.uri.includes('SYNTHETIC'),true);
 }finally{unbind();playback.stop();}
});
