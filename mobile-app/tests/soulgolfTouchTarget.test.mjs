import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{programVisualSource}from'./support/programVisualSource.mjs';
const s=()=>programVisualSource(),all=n=>Array.isArray(n)?n.flatMap(all):n&&typeof n==='object'?[n,...all(n.props?.children)]:[];
const p={latitude:41.45,longitude:-74.25},q={latitude:41.451,longitude:-74.249},now=100000,fix={...p,timestamp:now,accuracy:5},reference={tee:p,green:{latitude:41.452,longitude:-74.248},expiresAt:now+60000},clubs=[{id:'7',name:'7 Iron',carryYards:150},{id:'9',name:'9 Iron',carryYards:120},{id:'p',name:'Putter',carryYards:140}];
test('live tap-to-target and target-to-green reference are local great-circle yards, update with actual movement and use saved clubs',()=>{const {touchMeasurements}=s().load('soulgolf/touchTarget/model.ts'),{distanceMeters}=s().load('soulgolf/canonical/src/domain/golf.ts'),a=touchMeasurements({point:q,live:true,fix,reference,clubs,now}),b=touchMeasurements({point:q,live:true,fix:{...fix,latitude:41.4505},reference,clubs,now});assert.equal(a.origin,'live');assert.equal(a.toTargetYards,distanceMeters(p,q)/.9144);assert.equal(a.toGreenReferenceYards,distanceMeters(q,reference.green)/.9144);assert.notEqual(a.toTargetYards,b.toTargetYards);assert.equal(a.toGreenReferenceYards,b.toGreenReferenceYards);assert.ok(a.club);assert.notEqual(a.club.club.name,'Putter');assert.equal(touchMeasurements({point:q,live:true,fix,reference,clubs:[],now}).club,null);});
test('stale/inaccurate/simulated/future/missing GPS never silently becomes tee preview or recommends a club',()=>{const {touchMeasurements}=s().load('soulgolf/touchTarget/model.ts');for(const bad of [null,{...fix,timestamp:now-15001},{...fix,accuracy:21},{...fix,mocked:true},{...fix,timestamp:now+2001},{...fix,latitude:NaN}]){const out=touchMeasurements({point:q,live:true,fix:bad,reference,clubs,now});assert.equal(out.origin,'unavailable');assert.equal(out.toTargetYards,null);assert.equal(out.club,null);}const preview=touchMeasurements({point:q,live:false,fix:{...fix,latitude:42},reference,clubs,now});assert.equal(preview.origin,'tee-preview');assert.equal(preview.toTargetYards,touchMeasurements({point:q,live:true,fix,reference,clubs,now}).toTargetYards);});
test('expired/missing reference never supplies tee preview or green leg; independently valid live point distances still work',()=>{const {touchMeasurements}=s().load('soulgolf/touchTarget/model.ts');for(const ref of [null,{...reference,expiresAt:now-1},{...reference,expiresAt:'99999999'}]){const preview=touchMeasurements({point:q,live:false,fix,reference:ref,clubs,now});assert.equal(preview.toTargetYards,null);assert.equal(preview.toGreenReferenceYards,null);const live=touchMeasurements({point:q,live:true,fix,reference:ref,clubs,now});assert.equal(live.origin,'live');assert.equal(live.toGreenReferenceYards,null);}for(const point of [null,{latitude:Infinity,longitude:0},{latitude:90,longitude:0}])assert.equal(touchMeasurements({point,live:true,fix,reference,clubs,now}).toTargetYards,null);});
test('member bag entries survive Golf-route reads only for the owner, reject bad carries and clear on invalidation',()=>{const {createMemberBagSession}=s().load('soulgolf/touchTarget/memberBag.ts');let member='A';const a=createMemberBagSession('A',()=>member),b=createMemberBagSession('B',()=>member);a.save(clubs);assert.equal(a.read().length,3);assert.equal(b.read().length,0);assert.throws(()=>a.read().push(clubs[0]));member='B';assert.equal(a.read().length,0);assert.throws(()=>a.save(clubs));b.save([{id:'w',name:'Wedge',carryYards:80}]);assert.equal(b.read()[0].carryYards,80);assert.throws(()=>b.save([{id:'x',name:'Unknown',carryYards:401}]));b.dispose();assert.equal(b.read().length,0);assert.throws(()=>b.save([]));a.dispose();});
test('geographic screen inversion preserves real coordinates through bearing, pan and zoom; invalid screen values fail closed',()=>{const source=s(),{orientedHoleViewport}=source.load('soulgolf/satellite/holeViewport.ts');for(const orientation of ['vertical','horizontal']){const v=orientedHoleViewport([p,q,reference.green],390,525,orientation,{top:22,bottom:32,left:58,right:26});for(const point of [p,q,reference.green]){const r=v.unproject(v.project(point));assert.ok(Math.abs(point.latitude-r.latitude)<1e-10);assert.ok(Math.abs(point.longitude-r.longitude)<1e-10);}assert.equal(v.unproject({x:NaN,y:2}),null);}});
test('geographic taps and target dragging do not pan the map, while panning and pinch do not create targets',()=>{const {createGeographicInteraction}=s().load('soulgolf/geographicHole/interaction.ts'),selected=[],maps=[],g=createGeographicInteraction(390,525,t=>maps.push(t)),t=(x,y)=>({pageX:x,pageY:y,locationX:x,locationY:y});let target=null;g.configureTarget({current:()=>target,select:p=>{selected.push(p);target=p;}});g.begin([t(140,200)]);g.end();assert.deepEqual(target,{x:140,y:200});g.begin([t(140,200)]);g.move([t(160,220)],20,20);g.end();assert.deepEqual(target,{x:160,y:220});assert.equal(maps.length,0);const before=selected.length;g.begin([t(20,300)]);g.move([t(50,330)],30,30);g.end();assert.equal(selected.length,before);g.begin([t(0,0),t(100,0)]);g.move([t(0,0),t(200,0)],0,0);g.end();assert.equal(selected.length,before);});
test('native satellite supports tap and draggable selected point without provider calls',()=>{const source=s(),Surface=source.load('soulgolf/satellite/NativeSatelliteSurface.tsx').NativeSatelliteSurface,chosen=[],camera={center:p,zoom:17,heading:0,pitch:0,altitude:1000};let nodes=all(source.expand({type:Surface,props:{camera,width:390,height:525,target:q,onTarget:v=>chosen.push(v)}})),map=nodes.find(n=>n.type==='NativeGoogleMap');map.props.onPress({nativeEvent:{coordinate:q,action:'press'}});assert.deepEqual(chosen,[q]);map.props.onPress({nativeEvent:{coordinate:p,action:'marker-press'}});assert.equal(chosen.length,1);const marker=nodes.find(n=>n.props?.accessibilityLabel==='Selected touch target; drag to reposition');assert.equal(marker.props.draggable,true);marker.props.onDragEnd({nativeEvent:{coordinate:p}});assert.deepEqual(chosen.at(-1),p);});
test('actual individual-hole screen renders verified geographic geometry and keeps touch targeting opt-in',()=>{const source=programVisualSource(390,844,undefined,{initialStates:{SatelliteCourseScreen:{0:{ready:true,reason:''}}}}),Screen=source.load('soulgolf/satellite/SatelliteCourseScreen.tsx').SatelliteCourseScreen,c=new(source.load('soulgolf/canonical/src/data/teeTimes/discovery.ts').CourseBookingDiscovery)({search(){}},{}).directory().courses.find(c=>c.booking.key==='otterkill'),layout=source.load('soulgolf/fairwaymapper/layout.ts').fairwayMapperLayout(c,true),props={course:c,layout,map:null,onBack(){},targetMemberScope:'LOCAL-A',targetReadFix:async()=>fix};
 const render=()=>all(source.expand({type:Screen,props}));
 render().find(n=>n.props?.accessibilityLabel==='Show verified FairwayMapper and OpenStreetMap hole geometry').props.onPress();
 const nodes=render();
 assert.equal(nodes.some(n=>n.props?.testID==='premium-geographic-hole'),true);assert.equal(nodes.some(n=>n.props?.testID==='touch-target-status'),false);assert.equal(nodes.some(n=>n.props?.accessibilityLabel==='Clear touch target'),false);const other=all(source.expand({type:Screen,props:{...props,targetMemberScope:'LOCAL-B'}}));assert.ok(!other.some(n=>n.props?.testID==='touch-target-status'));});
test('touch model has no acquisition, persistence, logging or Watch transport; shared GPS retains exclusive lease adapter',()=>{for(const file of ['model.ts','memberBag.ts','useTouchTarget.ts'])assert.doesNotMatch(fs.readFileSync('soulgolf/touchTarget/'+file,'utf8'),/fetch\(|AsyncStorage|writeFile|console\.|WatchConnectivity|STRACKA/);const hook=fs.readFileSync('soulgolf/satellite/useHoleGPS.ts','utf8');assert.match(hook,/controller\?\.abort\(\)|request\?\.abort\(\)/);assert.match(hook,/5000/);assert.match(hook,/15000/);assert.doesNotMatch(hook,/watchPosition|startLocationUpdates/);});

test('all four native camera gestures are disabled for a hole while its yardage target remains draggable',()=>{
 const source=s();
 const {NativeSatelliteSurface}=source.load('soulgolf/satellite/NativeSatelliteSurface.tsx');
 const camera={center:p,zoom:17,heading:170,pitch:0,altitude:1000};
 const choices=[];
 const render=cameraLocked=>all(source.expand({type:NativeSatelliteSurface,props:{
  camera,width:390,height:525,cameraLocked,target:q,onTarget:point=>choices.push(point),
 }}));
 const locked=render(undefined);
 const cameraProps=locked.find(node=>node.type==='NativeGoogleMap').props;
 for(const prop of ['scrollEnabled','rotateEnabled','zoomEnabled','zoomTapEnabled']){
  assert.equal(cameraProps[prop],false,prop);
 }
 const marker=locked.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition');
 assert.equal(marker.props.draggable,true);
 marker.props.onDragEnd({nativeEvent:{coordinate:p}});
 assert.deepEqual(choices,[p]);
 assert.equal(render(false).find(node=>node.type==='NativeGoogleMap').props.scrollEnabled,true);
});

test('the fixed geographic camera ignores background swipes and pinches while a target drag still updates yardage input',()=>{
 const {createGeographicInteraction}=s().load('soulgolf/geographicHole/interaction.ts');
 const targets=[],changes=[];
 const g=createGeographicInteraction(390,525,transform=>changes.push(transform),true);
 const t=(x,y)=>({pageX:x,pageY:y,locationX:x,locationY:y});
 g.configureTarget({current:()=>({x:40,y:60}),select:point=>targets.push(point)});
 const fitted=g.read();
 g.begin([t(160,200)]);g.move([t(200,260)],40,60);g.end();
 g.begin([t(140,200),t(240,200)]);g.move([t(120,200),t(260,200)],0,0);g.end();
 assert.deepEqual(g.read(),fitted);
 assert.deepEqual(changes,[]);
 assert.deepEqual(targets,[]);
 g.begin([t(40,60)]);g.move([t(65,95)],25,35);g.end();
 assert.deepEqual(targets.at(-1),{x:65,y:95});
 assert.deepEqual(g.read(),fitted);
});
