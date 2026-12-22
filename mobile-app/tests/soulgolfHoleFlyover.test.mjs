import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';

const privateCatalog=process.env.SOULGOLF_TEST_ROUTE_CATALOG;
const catalogPath='soulgolf/satellite/data/v2RouteCatalog.json';
const source=programVisualSource(390,844,file=>readFileSync(file===catalogPath&&privateCatalog?privateCatalog:file,'utf8'));
const {planHoleFlyover,layoutFlyoverTrack,flyoverCameraAt,startHoleFlyover,createFlyoverVisits,HOLE_FLYOVER_DURATION_MS}=source.load('soulgolf/satellite/holeFlyover.ts');
const {fitTeeToGreenCamera}=source.load('soulgolf/satellite/model.ts');
const {v2CatalogLayout,v2CatalogLayoutForCourse,v2CatalogHoleLayouts}=source.load('soulgolf/satellite/v2RouteCatalog.ts');
const {withHoleFlyover}=source.load('soulgolf/satellite/HoleMapActions.tsx');
const catalog=JSON.parse(readFileSync(privateCatalog??catalogPath,'utf8'));
const point=(latitude,longitude)=>({latitude,longitude});
const dogleg=[point(41,-74),point(41.001,-74),point(41.002,-73.999),point(41.002,-73.997)];
const fit=fitTeeToGreenCamera(dogleg,dogleg[0],dogleg.at(-1),320,480);

test('Otterkill, PineHills and Palmetto each supply 18 source-bound camera routes, including Palmetto hole 8',{skip:!privateCatalog},()=>{
  const pilot=catalog.courses.filter(course=>['Otterkill Golf Country Club','Myrtlewood Golf Club'].includes(course.club));
  assert.equal(pilot.length,3);
  for(const course of pilot){
    const layout=v2CatalogLayout(course.publicCourseId);
    assert.equal(layout.paths.size,18);
    assert.equal(v2CatalogHoleLayouts(course.publicCourseId).size,18);
    assert.match(layout.attribution,/OpenStreetMap.*ODbL/);
    for(let hole=1;hole<=18;hole++){
      const path=layout.paths.get(hole),track=layoutFlyoverTrack(layout,hole);
      assert.ok(track,`${course.directoryName} hole ${hole}`);
      const camera=fitTeeToGreenCamera(path,path[0],path.at(-1),320,480);
      assert.ok(camera);
      assert.deepEqual(flyoverCameraAt(track,camera,0).center,path[0]);
      const finish=flyoverCameraAt(track,camera,1).center;
      assert.ok(Math.abs(finish.latitude-path.at(-1).latitude)<1e-10);
      assert.ok(Math.abs(finish.longitude-path.at(-1).longitude)<1e-10);
      for(let step=0;step<=30;step++){
        const frame=flyoverCameraAt(track,camera,step/30);
        assert.ok(Number.isFinite(frame.heading)&&frame.heading>=0&&frame.heading<360);
        assert.ok(frame.pitch>=0&&frame.pitch<=65&&frame.zoom>=3&&frame.zoom<=21);
      }
    }
  }
  const palmetto=pilot.find(course=>course.layout==='Palmetto Course');
  assert.equal(palmetto.holes.find(hole=>hole.number===8).osmRoute,'way/907051414');
});

test('the catalogue requires the same source and directory identity, and other verified layouts can play without catalogue entries',()=>{
  for(const entry of catalog.courses){
    const course={source:'course-api',key:'course:'+entry.publicCourseId,name:entry.directoryName,city:entry.city,state:entry.state,
      course:{id:entry.publicCourseId,source:'OpenGolfAPI / OpenStreetMap (coarse)',demo:false}};
    assert.equal(v2CatalogLayoutForCourse(course)?.directoryKey,course.key);
    assert.equal(v2CatalogLayoutForCourse({...course,name:course.name+' Other Layout'}),null);
    assert.equal(v2CatalogLayoutForCourse({...course,source:'booking'}),null);
  }
  assert.equal(v2CatalogLayout('ffffffff-ffff-ffff-ffff-ffffffffffff'),null);
  for(const [key,path] of [['synthetic-dogleg',dogleg],['synthetic-par-3',[point(33.1,-80.1),point(33.1012,-80.1005)]]]){
    const layout={kind:'fairwaymapper-osm',directoryKey:key,sourceHash:'a'.repeat(64),attribution:'OpenStreetMap',holeNumbers:[7],paths:new Map([[7,path]])};
    assert.ok(layoutFlyoverTrack(layout,7));
    assert.equal(layoutFlyoverTrack({...layout,ambiguousHoleNumbers:[7]},7),null);
    assert.equal(layoutFlyoverTrack({...layout,expiresAt:100},7,101),null);
    assert.equal(layoutFlyoverTrack(layout,7,0,point(51,-2)),null);
    assert.equal(layoutFlyoverTrack(layout,8),null);
  }
});

test('camera moves through the actual dogleg by playing distance, bypassing no mapped corner and rejecting unusable paths',()=>{
  const track=planHoleFlyover(dogleg);
  assert.ok(track&&fit);
  const centers=Array.from({length:121},(_,i)=>flyoverCameraAt(track,fit,i/120).center);
  const closest=vertex=>Math.min(...centers.map(p=>Math.hypot(p.latitude-vertex.latitude,p.longitude-vertex.longitude)));
  assert.ok(closest(dogleg[1])<.00007);
  assert.ok(closest(dogleg[2])<.00007);
  const first=flyoverCameraAt(track,fit,0),last=flyoverCameraAt(track,fit,1);
  assert.ok(Math.abs(first.heading)<1||Math.abs(first.heading-360)<1);
  assert.ok(Math.abs(last.heading-90)<2);
  const reference={...fit,zoom:17};
  assert.ok(flyoverCameraAt(track,reference,0).zoom>=18.4);
  assert.ok(flyoverCameraAt(track,reference,.465).zoom>=18.45);
  assert.ok(flyoverCameraAt(track,reference,1).zoom>=19.2);
  assert.equal(flyoverCameraAt(track,{...reference,zoom:20},1).zoom,20.5);
  for(const path of [[],[dogleg[0]], [dogleg[0],dogleg[0]],[point(91,0),dogleg.at(-1)],
    [point(0,179.999),point(0,-179.999)],[dogleg[0],point(42,-74)]])assert.equal(planHoleFlyover(path),null);
});

test('skip, natural finish, replay and a detached native map cancel every outstanding camera frame',()=>{
  const track=planHoleFlyover(dogleg);
  let time=0,seq=0,restores=0,finishes=0,accept=true;
  const pending=new Map(),frames=[];
  const driver={now:()=>time,request:callback=>{pending.set(++seq,callback);return seq;},cancel:id=>pending.delete(id),
    apply:camera=>{frames.push(camera);return accept;},restore:()=>restores++,complete:()=>finishes++};
  const step=ms=>{time+=ms;const current=[...pending.values()];pending.clear();current.forEach(callback=>callback());};
  const playback=startHoleFlyover(track,fit,driver);
  step(20);step(20);step(40);assert.equal(frames.length,2,'30 Hz bound');
  playback.stop();playback.stop();assert.equal(restores,1);assert.equal(finishes,1);assert.equal(pending.size,0);
  const before=frames.length;step(500);assert.equal(frames.length,before);
  startHoleFlyover(track,fit,driver);
  for(let elapsed=0;elapsed<HOLE_FLYOVER_DURATION_MS;elapsed+=40)step(40);
  assert.equal(restores,2);assert.equal(finishes,2);assert.equal(pending.size,0);
  const end=frames.at(-1).center;
  assert.ok(Math.abs(end.longitude-dogleg.at(-1).longitude)<1e-10);
  accept=false;startHoleFlyover(track,fit,driver);step(40);
  assert.equal(restores,3);assert.equal(finishes,3);assert.equal(pending.size,0);
});

function collect(node,predicate,result=[]){
  if(Array.isArray(node))node.forEach(child=>collect(child,predicate,result));
  else if(node&&typeof node==='object'){
    if(predicate(node))result.push(node);
    collect(node.props?.children,predicate,result);
  }
  return result;
}

test('the replay action appears next to Score, and a stale hole cannot control the next hole',()=>{
  const actions=[{label:'Previous hole',glyph:'‹',onPress(){}},{label:'Score',glyph:'Score',onPress(){}},{label:'Next hole',glyph:'›',onPress(){}}];
  const binding={key:'course:1',track:planHoleFlyover(dogleg),visited:createFlyoverVisits()};
  let replayed=0,skipped=0;
  const controls={key:binding.key,playing:false,play:()=>replayed++,skip:()=>skipped++};
  assert.deepEqual(withHoleFlyover(actions,binding,{...controls,key:'wrong-hole'}),actions);
  const visible=withHoleFlyover(actions,binding,controls);
  assert.deepEqual(visible.map(action=>action.glyph),['‹','Score','✈','›']);
  visible[2].onPress();assert.equal(replayed,1);
  const playing=withHoleFlyover(actions,binding,{...controls,playing:true});
  playing[2].onPress();assert.equal(skipped,1);
  assert.deepEqual(withHoleFlyover(actions,undefined,controls),actions);
});

test('native hole map waits for imagery, auto-plays once, skips in place, and replays on request',async()=>{
  let now=1000,id=0,controls=null;
  const callbacks=new Map(),cameraCalls=[];
  const originalRAF=globalThis.requestAnimationFrame,originalCancel=globalThis.cancelAnimationFrame,originalNow=Date.now;
  globalThis.requestAnimationFrame=callback=>{callbacks.set(++id,callback);return id;};
  globalThis.cancelAnimationFrame=handle=>callbacks.delete(handle);
  Date.now=()=>now;
  try{
    const renderer=programVisualSource(390,844,undefined,{effects:true,nativeOverrides:{AccessibilityInfo:{
      isReduceMotionEnabled:async()=>false,addEventListener:()=>({remove(){}}),
    }}});
    const Surface=renderer.load('soulgolf/satellite/NativeSatelliteSurface.tsx').NativeSatelliteSurface;
    const visit=createFlyoverVisits(),binding={key:'pilot/1',track:planHoleFlyover(dogleg),visited:visit};
    const port={getCamera:async()=>fit,animateCamera:camera=>cameraCalls.push(camera),setCamera:camera=>cameraCalls.push(camera)};
    const props={camera:fit,width:300,height:450,flyover:binding,onFlyoverControls:value=>{controls=value;}};
    const draw=()=>{const tree=renderer.expand({type:Surface,props});renderer.flushEffects();return tree;};
    let tree=draw(),map=collect(tree,node=>node.type==='NativeGoogleMap')[0];
    map.props.ref(port);map.props.onMapReady();await Promise.resolve();draw();assert.equal(callbacks.size,0);
    tree=draw();map=collect(tree,node=>node.type==='NativeGoogleMap')[0];map.props.onMapLoaded();
    await Promise.resolve();draw();tree=draw();
    assert.equal(visit.has(binding.key),true);
    assert.equal(controls?.playing,true);
    assert.equal(callbacks.size,1);
    const skip=collect(tree,node=>node.props?.testID==='hole-flyover-skip')[0];assert.ok(skip);
    now+=60;const first=[...callbacks.values()];callbacks.clear();first.forEach(cb=>cb());
    assert.ok(cameraCalls.some(camera=>camera.pitch>0));
    skip.props.onPress();tree=draw();assert.equal(controls?.playing,false);assert.equal(callbacks.size,0);
    assert.deepEqual(cameraCalls.at(-1),fit);
    assert.equal(collect(tree,node=>node.props?.testID==='hole-flyover-skip').length,0);
    draw();assert.equal(callbacks.size,0,'a score/map rerender must not auto-play again');
    controls.play();tree=draw();assert.equal(controls?.playing,true);assert.equal(callbacks.size,1);
    const resizedFit={...fit,center:{...fit.center},zoom:fit.zoom+.25};
    props.camera=resizedFit;
    props.height=530;
    props.flyover={...binding,track:planHoleFlyover(dogleg.map(point=>({...point})))};
    const refreshed=draw();
    assert.equal(collect(refreshed,node=>node.type==='NativeGoogleMap')[0].props.ref,map.props.ref);
    assert.equal(controls?.playing,true,'equivalent geometry and a resized map keep the active flight');
    assert.equal(callbacks.size,1);
    for(let elapsed=0;elapsed<HOLE_FLYOVER_DURATION_MS;elapsed+=60){
      now+=60;
      const frames=[...callbacks.values()];callbacks.clear();frames.forEach(callback=>callback());
    }
    draw();assert.equal(controls?.playing,false);assert.equal(callbacks.size,0);
    assert.deepEqual(cameraCalls.at(-1),resizedFit,'the full map returns at its current size');
    controls.play();draw();assert.equal(callbacks.size,1);
    props.flyover={...binding,track:planHoleFlyover([dogleg[0],point(41.003,-73.997)])};
    draw();draw();
    assert.equal(callbacks.size,0,'a changed playing line cancels the old route');
    assert.equal(controls?.playing,false,'the updated hole still offers replay');
    controls.play();draw();assert.equal(callbacks.size,1);
    controls.skip();draw();assert.equal(callbacks.size,0);
  }finally{
    globalThis.requestAnimationFrame=originalRAF;globalThis.cancelAnimationFrame=originalCancel;Date.now=originalNow;
  }
});

test('a late Golfbert map retains the same numbered flyover and supplies a labelled approximate replay when the numbered route cannot be used',async()=>{
  let now=1000,id=0,requests=0;
  const callbacks=new Map(),cameraCalls=[];
  const originalRAF=globalThis.requestAnimationFrame,originalCancel=globalThis.cancelAnimationFrame,originalNow=Date.now;
  globalThis.requestAnimationFrame=callback=>{callbacks.set(++id,callback);return id;};
  globalThis.cancelAnimationFrame=handle=>callbacks.delete(handle);
  Date.now=()=>now;
  try{
    const courseId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const feature={id:'fixture-numbered-hole',course_id:courseId,hole_number:5,feature_type:'hole_line',source:'osm',license:'odbl',
      geometry:{type:'LineString',coordinates:dogleg.map(({longitude,latitude})=>[longitude,latitude])}};
    const renderer=programVisualSource(390,844,undefined,{
      effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
      nativeOverrides:{
        AccessibilityInfo:{isReduceMotionEnabled:async()=>false,addEventListener:()=>({remove(){}})},
        NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
        UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
      },
      fetcher:async()=>{requests++;return Response.json({features:[feature]});},
    });
    const {ScorecardHoleAerial}=renderer.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
    const props={courseId:'course:'+courseId,courseName:'Example course rotation',hole:5,publicGeometryHole:5,
      publicGeometryCourseId:courseId,teeName:'White',par:4,yards:440,flyoverKey:'round:5',
      flyoverVisits:createFlyoverVisits(),fitAvailableHeight:true,
      holeActions:[{label:'Score',glyph:'Score',onPress(){}},{label:'Next hole',glyph:'›',onPress(){}}]};
    const draw=()=>{const tree=renderer.expand({type:ScorecardHoleAerial,props});renderer.flushEffects();return tree;};
    const tick=ms=>{
      now+=ms;
      const frames=[...callbacks.values()];callbacks.clear();frames.forEach(callback=>callback());
    };
    const settle=async()=>{
      let tree;
      for(let i=0;i<7;i++){tree=draw();await new Promise(resolve=>setImmediate(resolve));}
      return tree;
    };
    let tree=await settle();
    const map=collect(tree,node=>node.type==='NativeGoogleMap')[0];
    assert.ok(map);
    const port={getCamera:async()=>fit,animateCamera:camera=>cameraCalls.push(camera),setCamera:camera=>cameraCalls.push(camera)};
    map.props.ref(port);
    map.props.onMapReady();
    map.props.onMapLoaded();
    tree=await settle();
    assert.equal(callbacks.size,1,'the numbered flyover starts after imagery is ready');
    tick(80);
    assert.ok(cameraCalls.some(camera=>camera.pitch>0));
    const paidMap=(points)=>({data:{label:'Example course · Hole 5',tee:points[0],green:points.at(-1),
      polygons:[{key:'Fairway0',fill:'#A2D67B55',points:[points[0],points[1],points.at(-1)]},
        {key:'Green0',fill:'#64C85077',points:[points.at(-1),point(points.at(-1).latitude+.0001,points.at(-1).longitude),point(points.at(-1).latitude,points.at(-1).longitude+.0001)]}]}});
    props.courseId='golfbert-preview-12345';
    props.mapOnly=true;
    props.paidPreview=paidMap(dogleg);
    tree=await settle();
    assert.equal(collect(tree,node=>node.type==='NativeGoogleMap')[0].props.ref,map.props.ref);
    assert.equal(callbacks.size,1,'a matching fallback map does not interrupt the route');
    assert.equal(requests,1,'adding imagery does not discard or reacquire the numbered route');
    for(let elapsed=0;elapsed<HOLE_FLYOVER_DURATION_MS;elapsed+=60)tick(60);
    tree=await settle();
    assert.equal(callbacks.size,0);
    assert.equal(collect(tree,node=>node.props?.testID==='hole-flyover-action')[0]?.props.accessibilityLabel,'Replay hole flyover');

    const alternate=dogleg.map(p=>point(p.latitude+.003,p.longitude));
    props.paidPreview=paidMap(alternate);
    tree=await settle();
    const action=collect(tree,node=>node.props?.testID==='hole-flyover-action')[0];
    assert.equal(action?.props.accessibilityLabel,'Replay approximate hole flyover',
      'a mismatching numbered route is withheld, but the current aerial retains a camera preview');
    action.props.onPress();tree=await settle();tick(60);
    assert.equal(callbacks.size,1);
    assert.ok(cameraCalls.at(-1).center.latitude>=alternate[0].latitude);
    assert.ok(collect(tree,node=>node.type==='Text'&&node.props?.children?.includes('Approximate flyover')).length);
    collect(tree,node=>node.props?.testID==='hole-flyover-skip')[0].props.onPress();
    await settle();assert.equal(callbacks.size,0);
  }finally{
    globalThis.requestAnimationFrame=originalRAF;globalThis.cancelAnimationFrame=originalCancel;Date.now=originalNow;
  }
});
