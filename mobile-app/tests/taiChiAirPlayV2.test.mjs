import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createAirPlayMediaHandler,makePrivateSigner,developmentOrigin,privateBucket,leaseSeconds} from '../../supabase/functions/tai-chi-airplay-v2/handler.mjs';
const require=createRequire(import.meta.url);
const {createPlayback}=require('../taiChi/nativeMemberPlayback.js');
const {createDrivers,bindEvents}=require('../taiChi/nativeExpoDrivers.js');
const {createSession}=require('../taiChi/memberMediaSession.js');
const catalog=JSON.parse(readFileSync(new URL('../vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-workout-catalog-v2.json',import.meta.url)));
const assets=JSON.parse(readFileSync(new URL('../taiChi/airplayAssets.json',import.meta.url)));
const backendAssets=JSON.parse(readFileSync(new URL('../../supabase/functions/tai-chi-airplay-v2/assets.json',import.meta.url)));
const now=Date.now();
const origin='https://dscbavbnlubfmfhudqwy.supabase.co';
const memberId='00000000-0000-4000-8000-000000000001';
const lease=(asset,expires=180000)=>({url:`${developmentOrigin}/storage/v1/object/sign/${privateBucket}/tai-chi-v2/airplay/${asset.sha256}.mp4?token=synthetic`,sha256:asset.sha256,expiresAt:new Date(now+expires).toISOString()});
const member=()=>({userId:memberId,accessToken:'synthetic-private-member-token'});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Emitter{
 constructor(){this.listeners=new Map();}
 addListener(name,callback){const group=this.listeners.get(name)??new Set();group.add(callback);this.listeners.set(name,group);return {remove:()=>group.delete(callback)};}
 emit(name,event={}){for(const callback of [...(this.listeners.get(name)??[])])callback(event);}
}
class AirPlayVideo extends Emitter{
 constructor(){super();this.status='idle';this.currentTime=0;this.playing=false;this.muted=false;this.sources=[];this.playCalls=0;}
 async replaceAsync(source){this.sources.push(source);this.currentTime=0;this.status=source?'loading':'idle';this.emit('statusChange',{status:this.status});this.emit('sourceChange',{source});}
 pause(){this.playing=false;this.emit('playingChange',{isPlaying:false});}
 play(){this.playCalls++;this.playing=true;this.emit('playingChange',{isPlaying:true});}
 end(){this.currentTime=0;this.playing=false;this.emit('playingChange',{isPlaying:false});this.emit('playToEnd');}
}
const unusedAudio=()=>new Proxy({}, {get(){throw Error('V2 must use one audio/video player');}});

test('all 41 reviewed movements plus opening and closing have identical client/server asset manifests',()=>{
 assert.deepEqual(assets,backendAssets);
 assert.equal(Object.keys(assets).length,43);
 for(const workout of catalog.workouts)for(const segment of workout.segments){
  assert.equal(assets[segment.videoAssetId].durationSeconds,segment.durationSeconds);
  assert.equal(assets[segment.videoAssetId].assetId,segment.videoAssetId+'-airplay');
 }
});

test('AirPlay replacement waits for the exact installed item, never stale source-load metadata',async()=>{
 const videoPlayer=new AirPlayVideo();const {video}=createDrivers({videoPlayer,audioPlayer:unusedAudio()});
 videoPlayer.replaceAsync=async()=>{};
 let ready=false;
 const url='https://media.invalid/exact';
 const opening=video.replace({url,position:0,allowInstalledPlayback:true,isCurrent:()=>true}).then(()=>{ready=true;});
 await flush();
 videoPlayer.emit('sourceLoad',{videoSource:{uri:url}});
 videoPlayer.emit('sourceChange',{source:{uri:'https://media.invalid/old'}});
 await flush();assert.equal(ready,false);
 videoPlayer.emit('sourceChange',{source:{uri:url}});
 await opening;assert.equal(ready,true);
 assert.equal(videoPlayer.muted,false);
});

test('opening bow advances once and every movement plays in order when AirPlay resets the clock at natural end',async()=>{
 for(const count of [5,13]){
  const workout=catalog.workouts.find(workout=>workout.segments.length===count);assert.ok(workout);
  const videoPlayer=new AirPlayVideo(),audioPlayer=unusedAudio(),drivers=createDrivers({videoPlayer,audioPlayer});
  const completions=[];const requestedAssets=[];
  const playback=createPlayback({catalog,narratedAssets:assets,...drivers,now:()=>now,mediaOrigin:developmentOrigin,autoPlayOnOpen:true,getMember:async()=>member(),resolve:async asset=>{requestedAssets.push(asset.assetId);return lease(asset);},onComplete:value=>completions.push(value)});
  const unbind=bindEvents({playback,videoPlayer,audioPlayer,singleTrack:true});
  try{
   await playback.open(workout.workoutId);assert.equal(playback.getSnapshot().role,'opening');assert.equal(videoPlayer.status,'loading','receiver has not sent metadata');assert.equal(videoPlayer.playCalls,1);
   videoPlayer.end();videoPlayer.emit('playToEnd');await flush();
   assert.equal(playback.getSnapshot().index,0);assert.equal(playback.getSnapshot().role,'movement');assert.equal(playback.getSnapshot().position,0);
   for(let i=0;i<count;i++){
    assert.equal(playback.getSnapshot().index,i);
    await playback.videoTime(119.98);
    assert.equal(playback.getSnapshot().index,i,'time update alone cannot restart or advance a single-track clip');
    videoPlayer.end();await flush();
   }
   assert.equal(playback.getSnapshot().role,'closing');assert.equal(playback.getSnapshot().completedMovements,count);
   videoPlayer.end();await flush();assert.equal(playback.getSnapshot().role,'complete');assert.equal(completions.length,1);assert.equal(completions[0].complete,true);
   assert.equal(requestedAssets[0],assets.opening.assetId);assert.equal(requestedAssets.at(-1),assets.closing.assetId);
   assert.ok(requestedAssets.every(id=>id.endsWith('-airplay')));
  }finally{unbind();}
 }
});

test('an installed movement that ignored play while loading starts automatically when ready',async()=>{
 const videoPlayer=new AirPlayVideo(),audioPlayer=unusedAudio();
 videoPlayer.play=function(){
  this.playCalls++;
  if(this.status==='readyToPlay'){this.playing=true;this.emit('playingChange',{isPlaying:true});}
 };
 const playback=createPlayback({catalog,narratedAssets:assets,...createDrivers({videoPlayer,audioPlayer}),
  now:()=>now,mediaOrigin:developmentOrigin,autoPlayOnOpen:true,getMember:async()=>member(),resolve:async asset=>lease(asset)});
 const unbind=bindEvents({playback,videoPlayer,audioPlayer,singleTrack:true});
 const ready=async()=>{
  videoPlayer.status='readyToPlay';videoPlayer.emit('statusChange',{status:'readyToPlay'});
  await new Promise(resolve=>setTimeout(resolve,220));
 };
 try{
  await playback.open(catalog.workouts[0].workoutId);
  assert.equal(videoPlayer.playing,false);
  await ready();assert.equal(videoPlayer.playing,true);
  videoPlayer.end();videoPlayer.emit('playToEnd');await flush();
  assert.equal(playback.getSnapshot().role,'movement');assert.equal(playback.getSnapshot().index,0);
  assert.equal(videoPlayer.playing,false,'the new native item is installed but still loading');
  await ready();assert.equal(videoPlayer.playing,true,'first movement starts without another tap');
  const calls=videoPlayer.playCalls;
  playback.pause();await ready();assert.equal(videoPlayer.playCalls,calls,'intentional pause is respected');
  await playback.resume();assert.equal(videoPlayer.playing,true);
  videoPlayer.end();await flush();assert.equal(playback.getSnapshot().index,1,'the completed movement advances exactly once');
 }finally{unbind();}
});

test('manual next, pause, resume and seek keep the installed narration clip and honor authorized media',async()=>{
 const videoPlayer=new AirPlayVideo(),audioPlayer=unusedAudio(),drivers=createDrivers({videoPlayer,audioPlayer});
 const playback=createPlayback({catalog,narratedAssets:assets,...drivers,now:()=>now,mediaOrigin:developmentOrigin,autoPlayOnOpen:true,getMember:async()=>member(),resolve:async asset=>lease(asset)});
 const unbind=bindEvents({playback,videoPlayer,audioPlayer,singleTrack:true});
 try{
  await playback.open(catalog.workouts[0].workoutId);await playback.next();assert.equal(playback.getSnapshot().index,0);
  await playback.next();assert.equal(playback.getSnapshot().index,1);
  videoPlayer.status='readyToPlay';videoPlayer.currentTime=35;await playback.videoTime(35);
  playback.pause();const replacements=videoPlayer.sources.length;
  await playback.resume();assert.equal(videoPlayer.sources.length,replacements);assert.equal(videoPlayer.currentTime,35);
  await playback.seek(12);assert.equal(videoPlayer.currentTime,12);assert.equal(videoPlayer.sources.length,replacements);
  playback.pause();await playback.next();assert.equal(playback.getSnapshot().paused,true);
  assert.equal(playback.getSnapshot().position,0);
 }finally{unbind();}
});

test('V2 lease must address the exact private hashed object and preserve a bounded lifetime',async()=>{
 const asset=assets.opening;
 for(const source of [async()=>({...lease(asset),url:lease(asset).url.replace(asset.sha256,'0'.repeat(64))}),async()=>lease(asset,182000),async()=>({...lease(asset),url:lease(asset).url.replace(developmentOrigin,origin)})]){
  let denied=0;const s=createSession({now:()=>now,airplay:true,mediaOrigin:developmentOrigin,resolve:source,onDenied:()=>denied++});s.setMember(member());await assert.rejects(s.source(asset),/UNTRUSTED_MEDIA/);assert.equal(denied,1);
 }
 const s=createSession({now:()=>now,airplay:true,mediaOrigin:developmentOrigin,resolve:async asset=>lease(asset),onDenied:()=>{throw Error('unexpected denial');}});s.setMember(member());assert.equal((await s.source(asset)).sha256,asset.sha256);
});

const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
function backend(eligible=true,publicBucket=false){
 const requested=[];
 const fetcher=async(url,options)=>{requested.push({url,options});if(url===origin+'/auth/v1/user')return json({id:memberId,is_anonymous:false});if(url===origin+'/rest/v1/rpc/soulanova_get_my_all_access')return json({schemaVersion:1,memberId,entitlementKey:'soulanova_all_access',active:eligible,accessUntil:new Date(now+86400000).toISOString()});if(url===developmentOrigin+'/storage/v1/bucket/'+privateBucket)return json({id:privateBucket,public:publicBucket});if(url.startsWith(developmentOrigin+'/storage/v1/object/sign/')){assert.deepEqual(JSON.parse(options.body),{expiresIn:leaseSeconds});return json({signedURL:url.replace(developmentOrigin+'/storage/v1','')+'?token=synthetic'});}throw Error('Unexpected request');};
 const sign=makePrivateSigner({origin:developmentOrigin,serviceRoleKey:'synthetic-private-service-key',fetcher});
 const handler=createAirPlayMediaHandler({origin:developmentOrigin,productionPublicKey:'synthetic-production-public-key',assets:backendAssets,sign,fetcher,now:()=>now});
 return {handler,requested};
}
function request(body,token=true){return new Request(developmentOrigin+'/functions/v1/tai-chi-airplay-v2',{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer synthetic-member'}:{})},body:JSON.stringify(body)});}
test('private V2 signer revalidates production membership, accepts manifest IDs only and refuses a public bucket',async()=>{
 const body={assetId:assets.opening.assetId,kind:'video'};
 const {handler,requested}=backend();
 assert.equal((await handler(request(body,false))).status,401);assert.equal(requested.length,0);
 assert.equal((await handler(request({...body,assetId:'anything-else'}))).status,404);assert.equal(requested.length,2);
 const ok=await handler(request(body));assert.equal(ok.status,200);const value=await ok.json();assert.equal(value.sha256,assets.opening.sha256);assert.equal(value.url,lease(assets.opening).url);
 const inactive=backend(false);assert.equal((await inactive.handler(request(body))).status,403);assert.ok(inactive.requested.every(call=>call.url.startsWith(origin)));
 const publicStorage=backend(true,true);assert.equal((await publicStorage.handler(request(body))).status,503);assert.ok(!publicStorage.requested.some(call=>call.url.includes('/object/sign/')));
});
