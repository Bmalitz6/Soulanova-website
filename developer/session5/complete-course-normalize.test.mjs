import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeCompleteCourse,selectNormalizedCompleteHole,calculateCompleteTargetDistance} from './complete-course-normalize.mjs';
const bounds={west:-74.31,east:-74.19,south:41.43,north:41.51};
const point=(n=0)=>({latitude:41.46+n*.0001,longitude:-74.25});
function fixture(publicId='2XS4FGGP'){
 const holes=Array.from({length:18},(_,i)=>({holeId:i+1,holeNumber:i+1,par:4,yardage:340,allocation:i+1,teeGPSCoordinate:point(),greenGPSCoordinate:point(10),approachGPSCoordinate:point(8)}));
 const tees=Array.from({length:6},(_,i)=>({teeId:i+1,courseId:7,teeName:'Synthetic '+i,rating:35.2,slope:115,par:36,yardage:3100,courseTeeType:i<3?'FrontNine':'BackNine',holes:holes.slice(i<3?0:9,i<3?9:18).map(h=>({...h,yardage:350+i}))}));
 const root={publicId,name:'Synthetic course',holes,courses:[{courseId:7,name:'Synthetic layout',courseHoleType:'EighteenHole',tees}],myFrontTeeId:1,myBackTeeId:4};
 const gps=holes.flatMap(h=>['HoleBoundry','GreenTrace','FairwayTrace','BunkerTrace','WaterTrace'].map(gpsType=>({holeId:h.holeId,gpsType,shapes:[[point(),point(2),point(3)]]})));
 gps.push({holeId:1,gpsType:'FrontMarker',gpsCoordinate:point(9)},{holeId:1,gpsType:'CenterMarker',gpsCoordinate:point(10)},{holeId:1,gpsType:'BackMarker',gpsCoordinate:point(11)});
 return {root,gps,options:{expectedPublicId:publicId,bounds}};
}
for(const publicId of ['2XS4FGGP','2FYFPX7Z'])test('one '+publicId+' source projects18 roots+6nine cards, scorecard and all supported feature coverage',()=>{
 const f=fixture(publicId),r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes.length,18);assert.equal(r.teeCards.length,6);assert.equal(r.coverage.holesWithGeometry,18);assert.equal(r.coverage.featureChainCounts.BunkerTrace,18);assert.equal(r.coverage.featureHoleCounts.GreenTrace,18);assert.equal(r.coverage.referenceCounts.green,18);assert.equal(r.coverage.markerCounts.FrontMarker,1);assert.equal(r.teeCards[0].rating.value,35.2);assert.equal(r.teeCards[0].slope.value,115);assert.equal(r.teeCards[0].declaredRows,9);assert.equal(r.teeCards[0].coversAll18RootIdentities,false);assert.equal(r.providerFrontTeeId,1);assert.equal(r.providerBackTeeId,4);
});
test('a selected nine-card row uses exact root ID; absent back-nine tee row keeps root facts and geometry',()=>{
 const f=fixture(),r=normalizeCompleteCourse(f.root,f.gps,f.options),front=selectNormalizedCompleteHole(r,1,{courseId:7,teeId:1}),back=selectNormalizedCompleteHole(r,18,{courseId:7,teeId:1});
 assert.equal(front.facts.publishedDistance.value,350);assert.match(front.facts.par.sourcePath,/courses\[0\].tees\[0\]/);assert.equal(back.selectedTeeRow,null);assert.equal(back.facts.par.value,4);assert.equal(back.facts.par.sourcePath,'holes[17].par');assert.equal(back.geometry.length,5);assert.equal(back.holeId,18);assert.equal(back.references.green.sourcePath,'holes[17].greenGPSCoordinate');
});
test('identity swaps, missing trusted expectedID and invalid reviewed bounds fail without accepting payload-selected authority',()=>{
 const f=fixture();for(const options of [{...f.options,expectedPublicId:'2FYFPX7Z'},{bounds},{...f.options,bounds:{...bounds,west:181}},{...f.options,bounds:null}])assert.throws(()=>normalizeCompleteCourse(f.root,f.gps,options));
});
test('published scorecard number never acquires a guessed unit or conversion',()=>{
 const f=fixture(),r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes[0].facts.publishedDistance.unit,'provider-unconfirmed');assert.equal(r.holes[0].facts.publishedDistance.value,340);
 assert.throws(()=>normalizeCompleteCourse(f.root,f.gps,{...f.options,scorecardUnit:{unit:'yards'}}));
 const explicit=normalizeCompleteCourse(f.root,f.gps,{...f.options,scorecardUnit:{unit:'meters',evidenceRef:'SYNTHETIC-UNIT-REVIEW'}});assert.equal(explicit.holes[0].facts.publishedDistance.value,340);assert.equal(explicit.holes[0].facts.publishedDistance.unit,'meters');
});
test('optional malformed scorecards/facts do not erase independent numbered hole geometry',()=>{
 const f=fixture();f.root.courses={bad:true};f.root.holes[0].par=4.5;f.root.holes[0].allocation=19;f.root.holes[0].yardage=0;
 const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes.length,18);assert.equal(r.teeCards.length,0);assert.equal(r.coverage.holesWithGeometry,18);assert.equal(r.holes[0].facts.par,null);assert.equal(r.holes[0].facts.handicapAllocation,null);assert.equal(r.holes[0].facts.publishedDistance,null);
});
test('zero placeholders, reversed/out-of-course/nonfinite coordinates are unavailable without suppressing valid fields',()=>{
 const f=fixture();f.root.holes[0].teeGPSCoordinate={latitude:0,longitude:0};f.root.holes[0].greenGPSCoordinate={latitude:-74.25,longitude:41.46};f.root.holes[0].approachGPSCoordinate={latitude:NaN,longitude:-74.25};const r=normalizeCompleteCourse(f.root,f.gps,f.options);
 assert.equal(r.holes[0].references.tee,null);assert.equal(r.holes[0].references.green,null);assert.equal(r.holes[0].references.approach,null);assert.equal(r.holes[0].geometry.length,5);
});
test('shape groups retain exact order, open chains and explicit closure without synthetic repair or fill',()=>{
 const f=fixture();f.gps=[{holeId:1,gpsType:'GreenTrace',shapes:[[point(2),point(3)],[point(4),point(5),point(4)]]}];const r=normalizeCompleteCourse(f.root,f.gps,f.options),g=r.holes[0].geometry;assert.equal(g.length,2);assert.deepEqual(g[0].points,[point(2),point(3)]);assert.equal(g[0].explicitlyClosed,false);assert.equal(g[1].explicitlyClosed,true);assert.equal(g[0].fillAllowed,false);
});
test('missing, short, repeated or invalid-point shapes do not count as usable geometry',()=>{
 const f=fixture();f.gps=[{holeId:1,gpsType:'GreenTrace',shapes:null},{holeId:1,gpsType:'FairwayTrace',shapes:[[point()]]},{holeId:1,gpsType:'BunkerTrace',shapes:[[point(),point()]]},{holeId:1,gpsType:'WaterTrace',shapes:[[point(),{latitude:0,longitude:0}]]}];const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.coverage.holesWithGeometry,0);assert.equal(r.coverage.sourceGPSRecords,4);assert.equal(r.issues.length,4);
});
test('duplicate FCB role stays withheld; green reference never becomes a center/pin marker',()=>{
 const f=fixture();f.gps=[{holeId:1,gpsType:'FrontMarker',gpsCoordinate:point(9)},{holeId:1,gpsType:'FrontMarker',gpsCoordinate:point(10)}];const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes[0].markers.length,0);assert.equal(r.holes[0].references.green.role,'green-reference');assert.equal(r.coverage.markerCounts.FrontMarker,undefined);assert.equal(r.hazardTargets.length,0);
});
test('invalid duplicate marker still makes role ambiguous; unrelated holes never lend targets',()=>{
 const f=fixture();f.gps=[{holeId:1,gpsType:'BackMarker',gpsCoordinate:point(9)},{holeId:1,gpsType:'BackMarker',gpsCoordinate:{latitude:0,longitude:0}},{holeId:999,gpsType:'CenterMarker',gpsCoordinate:point(10)}];const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes[0].markers.length,0);assert.equal(r.holes[1].markers.length,0);
});
test('hazard traces and unclassified markers do not acquire near/far/carry or pin semantics',()=>{
 const f=fixture();f.gps.push({holeId:1,gpsType:'DistanceMarker',gpsCoordinate:point(3)});const r=normalizeCompleteCourse(f.root,f.gps,f.options);const m=r.holes[0].markers.find(m=>m.role==='distance-marker');assert.equal(m.hazardMeaning,null);assert.equal(r.hazardTargets.length,0);assert.equal(r.hazardTargetStatus,'provider-semantics-unconfirmed');assert.ok(r.holes[0].geometry.some(g=>g.sourceType==='WaterTrace'));
});
test('computed distances identify Soulanova calculation and provider point separately',()=>{
 const f=fixture(),r=normalizeCompleteCourse(f.root,f.gps,f.options),target=r.holes[0].markers.find(m=>m.role==='green-center'),d=calculateCompleteTargetDistance(point(),target,{originKind:'tee-preview'});assert.equal(d.calculatedBy,'Soulanova');assert.equal(d.targetProvidedBy,'STRACKA');assert.equal(d.originKind,'tee-preview');assert.ok(d.meters>100&&d.meters<120);assert.ok(Math.abs(d.yards-d.meters/.9144)<1e-9);
});
test('live distance rejects stale, future, inaccurate and mocked fixes but accepts fresh validated input',()=>{
 const f=fixture(),r=normalizeCompleteCourse(f.root,f.gps,f.options),target=r.holes[0].references.green,now=100000,origin={...point(),timestamp:now,horizontalAccuracy:5,mocked:false};assert.ok(calculateCompleteTargetDistance(origin,target,{originKind:'device-gps',now}));assert.ok(calculateCompleteTargetDistance({...origin,horizontalAccuracy:0},target,{originKind:'device-gps',now}));assert.ok(calculateCompleteTargetDistance({...origin,mocked:undefined},target,{originKind:'device-gps',now}));for(const change of [{timestamp:now-15001},{timestamp:now+2001},{horizontalAccuracy:21},{mocked:true},{mocked:'false'}])assert.equal(calculateCompleteTargetDistance({...origin,...change},target,{originKind:'device-gps',now}),null);
});
test('missing canonical numbers are never filled from array or tee-local order',()=>{
 const f=fixture();delete f.root.holes[0].holeNumber;const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes.length,17);assert.equal(selectNormalizedCompleteHole(r,1),null);assert.equal(r.coverage.numberedHoles,17);assert.equal(r.coverage.holesWithGeometry,17);
});
test('bounded geometry processing isolates oversized group without discarding other holes',()=>{
 const f=fixture();f.gps[0].shapes=Array(65).fill([point(),point(2)]);const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes.length,18);assert.ok(r.issues.some(i=>i.code==='GPS_SHAPE_GROUP_LIMIT'));assert.equal(r.coverage.featureHoleCounts.HoleBoundry,17);assert.equal(r.coverage.holesWithGeometry,18);
});

test('existing compressed data precedence feeds the same normalized course without a second acquisition',async()=>{
 const {gzipSync}=await import('node:zlib'),{withGPSRepresentation}=await import('./gps-response-representation.mjs');
 const f=fixture('2FYFPX7Z');const raw={...f.root,gpsItems:null,data:gzipSync(JSON.stringify(f.gps)).toString('base64')};
 const counts=withGPSRepresentation(raw,(decoded,representation)=>{assert.equal(representation.decodeStatus,'decoded');const normalized=normalizeCompleteCourse(decoded,decoded.gpsItems,f.options);return normalized.coverage;});
 assert.equal(counts.numberedHoles,18);assert.equal(counts.holesWithGeometry,18);assert.equal(raw.gpsItems,null);
});
test('future course review requires its own explicit identity and independent bounds',async()=>{
 const {defineReviewedCourse,reviewedCourse}=await import('./reviewed-course-registry.mjs');const metadata={publicId:'FUTURE',name:'Synthetic future course',bounds:{west:10,east:11,south:20,north:21},boundsEvidenceRef:'SYNTHETIC-BOUNDS',identityReview:{displayName:'Synthetic future course',approvedNames:['Synthetic future course'],approvedLocalities:['Synthetic city'],regionCode:'TEST',countryCode:'XX',approvedAddresses:['Synthetic address']}};
 const c=defineReviewedCourse(metadata);assert.equal(c.identityReview.approvedNames[0],'Synthetic future course');assert.equal(c.bounds.west,10);metadata.identityReview.approvedNames[0]='Changed';metadata.bounds.west=9;assert.equal(c.bounds.west,10);assert.equal(c.identityReview.approvedNames[0],'Synthetic future course');assert.throws(()=>reviewedCourse('FUTURE'));assert.throws(()=>defineReviewedCourse({...metadata,identityReview:undefined}));
});
test('normalized projection preserves existing device32-group256-point50000-response limits',async()=>{
 const {COMPLETE_NORMALIZATION_LIMITS}=await import('./complete-course-normalize.mjs');assert.deepEqual(COMPLETE_NORMALIZATION_LIMITS,{groups:32,groupPoints:256,responsePoints:50000});
 const f=fixture();f.gps=[{holeId:1,gpsType:'GreenTrace',shapes:[Array.from({length:256},(_,i)=>point(i/100))]},{holeId:2,gpsType:'GreenTrace',shapes:[Array.from({length:257},(_,i)=>point(i/100))]}];const r=normalizeCompleteCourse(f.root,f.gps,f.options);assert.equal(r.holes[0].geometry.length,1);assert.equal(r.holes[1].geometry.length,0);assert.ok(r.issues.some(i=>i.code==='GPS_SHAPE_POINTS_INVALID'));
});
test('missing or oversized optional geometry cannot erase valid scorecards and numbered root references',()=>{
 const f=fixture();for(const absent of [null,undefined,{},Array(2001).fill({})]){const r=normalizeCompleteCourse(f.root,absent,f.options);assert.equal(r.holes.length,18);assert.equal(r.teeCards.length,6);assert.equal(r.coverage.holesWithGeometry,0);assert.equal(r.holes[0].facts.par.value,4);assert.ok(r.holes[0].references.green);assert.ok(r.issues.some(i=>i.code==='GPS_ITEMS_UNAVAILABLE'));}
});
