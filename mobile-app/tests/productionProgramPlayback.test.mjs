import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {createProgramMediaHandler} from '../../supabase/functions/membership-program-media/handler.mjs';
import {programVisualSource} from './support/programVisualSource.mjs';

const project='https://dscbavbnlubfmfhudqwy.supabase.co';
const development='https://rhkaerduobytsmezllpe.supabase.co';
const member='7027ead5-c8c6-42ec-8178-023737e815c2';
const time=Date.now();
const catalog=JSON.parse(fs.readFileSync(new URL('../vendor/session4-tai-chi/app/tai-chi-v2/tai-chi-workout-catalog-v2.json',import.meta.url)));
const meditation=JSON.parse(fs.readFileSync(new URL('../../supabase/functions/membership-program-media/catalog.json',import.meta.url)));
const chairYoga=JSON.parse(fs.readFileSync(new URL('../../supabase/functions/membership-program-media/chair-yoga-catalog.json',import.meta.url)));

test('production Tai Chi starts the exact signed opening bow and rejects a different object or project',async()=>{
  const {createAutoStartPlayback}=programVisualSource().load('taiChi/autoStart.ts');
  const bow=catalog.assetRegistry['tai-chi-opening-closing-bow'];
  const supported=project+'/storage/v1/object/sign/soulanova-paid-tai-chi/tai-chi-v2/'+bow.sha256+'.mov?token=fixture';
  for(const [url,expected] of [
    [supported,true],
    [supported.replace(bow.sha256,'0'.repeat(64)),false],
    [development+'/storage/v1/object/sign/soulanova-paid-media-dev/tai-chi-v2/other.mov?token=fixture',false],
  ]){
    let played=0,loaded=[];
    const driver={pause(){},clear(){},getPosition:()=>0,play:async()=>{played++;},
      replace:async request=>{loaded.push(request.url);}};
    const player=createAutoStartPlayback({
      catalog,mediaOrigin:project,now:()=>time,video:driver,audio:driver,
      getMember:async()=>({userId:member,accessToken:'fixture'}),
      resolve:async asset=>({url,sha256:asset.sha256,expiresAt:new Date(time+120_000).toISOString()}),
    });
    await player.open(catalog.workouts[0].workoutId);
    assert.equal(played,expected?1:0);
    assert.deepEqual(loaded,expected?[url]:[]);
    assert.equal(player.getSnapshot().paused,!expected);
    player.stop();
  }
});

function productionHandler({paid=true,publicBucket=false}={}){
  const signed=[];
  const backend=createProgramMediaHandler({
    origin:project,publishableKey:'test-public',serviceKey:'test-service',meditation,chairYoga,now:()=>time,
    fetcher:async(input,init)=>{
      const url=new URL(input);
      assert.equal(url.origin,project);
      if(url.pathname==='/auth/v1/user')return Response.json({id:member,is_anonymous:false});
      if(url.pathname==='/rest/v1/rpc/soulanova_get_my_all_access')return Response.json({
        schemaVersion:1,memberId:member,entitlementKey:'soulanova_all_access',
        active:paid,accessUntil:new Date(time+90_000).toISOString(),
      });
      if(url.pathname.endsWith('/bucket/soulanova-paid-program-media')){
        return Response.json({id:'soulanova-paid-program-media',public:publicBucket});
      }
      assert.match(url.pathname,/^\/storage\/v1\/object\/sign\/soulanova-paid-program-media\/(chair-yoga|meditation)\//);
      assert.equal(init.headers.authorization,'Bearer test-service');
      signed.push(url.pathname);
      return Response.json({signedURL:url.pathname.replace('/storage/v1','')+'?token=fixture'});
    },
  });
  const invoke=(body,token='member')=>backend(new Request(project+'/functions/v1/membership-program-media',{
    method:'POST',headers:token?{authorization:'Bearer '+token}:{},body:JSON.stringify(body),
  }));
  return {invoke,signed};
}

test('production signs the chosen Chair Yoga video and Meditation tracks for an eligible member',async()=>{
  const {invoke,signed}=productionHandler();
  const signIn={access_token:'member',user:{id:member,is_anonymous:false}};
  const visual=programVisualSource(390,844,undefined,{supabaseBoundary:{
    supabaseProjectUrl:project,supabase:{
      auth:{getSession:async()=>({data:{session:signIn}})},
      functions:{invoke:async(endpoint,{body})=>{
        assert.equal(endpoint,'membership-program-media');
        const response=await invoke(body);
        return {data:await response.json(),error:response.ok?null:response.status};
      }},
    },
  }});
  const {readChairYogaMemberMedia,chairYogaMemberMediaConfigured}=visual.load('chairYogaMemberMedia.ts');
  assert.equal(chairYogaMemberMediaConfigured,true);
  const first=await readChairYogaMemberMedia(member,'IMG_4285',1);
  assert.match(first.videoURL,/\/chair-yoga\/IMG_4285\.mp4\?token=/);
  assert.match(first.narrationURL,/\/chair-yoga\/IMG_4285-loop-1-miriam-review\.mp3\?token=/);
  const next=await readChairYogaMemberMedia(member,'IMG_4285',3);
  assert.equal(next.narrationURL,null);
  assert.equal(signed.some(path=>path.includes('loop-3')),false);

  const {resolveMemberMeditationAudio}=visual.load('meditationMemberAudio.ts');
  const audio=await resolveMemberMeditationAudio({
    voiceFile:'Soulanova_Calm_Breathing_Voice.mp3',oceanFile:'Soulanova_Ocean_10min.mp3',
  },member);
  assert.match(audio.voiceURL,/\/meditation\/Soulanova_Calm_Breathing_Voice\.mp3\?token=/);
  assert.match(audio.oceanURL,/\/meditation\/Soulanova_Ocean_10min\.mp3\?token=/);
  assert.ok(audio.expiresAt>time);
  await assert.rejects(readChairYogaMemberMedia('another-member','IMG_4285',1),/sign in/i);
});

test('production declines unentitled users, invalid assets, and public storage',async()=>{
  const request={program:'chair-yoga',movementId:'IMG_4285',pass:1};
  const denied=productionHandler({paid:false});
  assert.equal((await denied.invoke(request)).status,403);
  assert.deepEqual(denied.signed,[]);
  const exposed=productionHandler({publicBucket:true});
  assert.equal((await exposed.invoke(request)).status,503);
  assert.deepEqual(exposed.signed,[]);
  const privateBucket=productionHandler();
  assert.equal((await privateBucket.invoke(request,'')).status,401);
  assert.equal((await privateBucket.invoke({...request,movementId:'../IMG_4285'})).status,400);
  assert.deepEqual(privateBucket.signed,[]);
});
