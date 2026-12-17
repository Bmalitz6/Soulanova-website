import {Buffer} from 'node:buffer';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {programVisualSource} from './support/programVisualSource.mjs';
function source(){return programVisualSource();}
test('public FairwayMapper hole geometry is available to every member while private owner exports remain separately gated',()=>{const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),directory=new CourseBookingDiscovery({search(){throw Error('NETWORK FORBIDDEN');}},{}).directory().courses,{fairwayMapperLayout,fairwayMapperCourseThumbnailLayout}=s.load('soulgolf/fairwaymapper/layout.ts');for(const c of directory.filter(c=>['otterkill','stony-ford'].includes(c.booking.key))){const layout=fairwayMapperLayout(c,false);assert.ok(layout,'public reviewed geometry must not depend on owner account state');assert.deepEqual(layout.holeNumbers,Array.from({length:18},(_,i)=>i+1));assert.equal(layout.kind,'fairwaymapper-osm');assert.match(layout.attribution,/OpenStreetMap/);assert.ok(layout.paths.get(1).length>=2);assert.equal(layout.facts.get(1).par,5);assert.ok(layout.context.get(1).some(v=>v.kind==='bunker'));assert.ok(layout.context.get(1).some(v=>v.kind==='green'));assert.equal(fairwayMapperCourseThumbnailLayout({...c,name:'Wrong course'}),null);assert.equal(fairwayMapperCourseThumbnailLayout({...c,zip:'00000'}),null);}});

test('merged provider Stony Ford identity exposes the reviewed FairwayMapper course thumbnail despite a provider locality coordinate',()=>{
 const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperCourseThumbnailLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{bookingLinks}=s.load('soulgolf/canonical/src/data/teeTimes/bookingLinks.ts');
 const booking=bookingLinks.find(value=>value.key==='stony-ford'),course={id:'og-stony-ford',name:'Stony Ford Golf Course',city:'Montgomery',state:'NY',postalCode:'10916',location:{latitude:41.49,longitude:-74.25},osmRef:{type:'way',id:382389545},holes:[],tees:[],source:'OpenGolfAPI · reviewed OSM identity way/382389545',demo:false};
 const discovery={key:'course:og-stony-ford',name:course.name,city:course.city,state:course.state,zip:course.postalCode,booking,course,source:'course-api'},layout=fairwayMapperCourseThumbnailLayout(discovery);
 assert.ok(layout,'the exact reviewed OSM source association should enable the existing FairwayMapper renderer');
 assert.deepEqual(layout.holeNumbers,Array.from({length:18},(_,i)=>i+1));
 assert.equal(layout.directoryKey,'course:og-stony-ford');
 assert.match(layout.attribution,/OpenStreetMap.*ODbL/);
 assert.equal(fairwayMapperCourseThumbnailLayout({...discovery,course:{...course,osmRef:{type:'way',id:123}}}),null,'another OSM object cannot borrow Stony Ford artwork');
});
test('normal provider discovery can recover a missing optional booking field only through the exact reviewed course matcher',()=>{
 const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperCourseThumbnailLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{reviewedDirectoryBinding}=s.load('soulgolf/completeCourse/reviewedDirectory.ts'),directoryRow=new CourseBookingDiscovery({search(){throw Error('network forbidden');}},{}).directory().courses.find(value=>value.booking.key==='stony-ford');
 const provider={...directoryRow,key:'course:stony-3182',source:'course-api',booking:undefined,course:{id:'3182',name:'Stony Ford Golf Course',city:'Montgomery',state:'NY',postalCode:'10916',osmRef:{type:'way',id:382389545},holes:[],tees:[],source:'OpenGolfAPI'} };
 assert.equal(reviewedDirectoryBinding(provider).publicId,'2XS4FGGP');
 assert.equal(fairwayMapperCourseThumbnailLayout(provider).directoryKey,provider.key,'the layout is rebound to the selected provider result');
 assert.equal(fairwayMapperCourseThumbnailLayout({...provider,course:{...provider.course,name:'Different Golf Course'}}),null,'a nonmatching course cannot borrow reviewed artwork');
});
test('actual course-card renderer rebinds cached FairwayMapper geometry to each provider result key',()=>{
 const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{bookingLinks}=s.load('soulgolf/canonical/src/data/teeTimes/bookingLinks.ts'),{fairwayMapperCourseThumbnailLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{CourseThumbnail}=s.load('soulgolf/memberCourses/CourseThumbnail.tsx');
 const booking=bookingLinks.find(value=>value.key==='stony-ford'),directoryRow=new CourseBookingDiscovery({search(){throw Error('NETWORK FORBIDDEN');}},{}).directory().courses.find(value=>value.booking.key==='stony-ford');
 const primed=fairwayMapperCourseThumbnailLayout(directoryRow);assert.equal(primed.directoryKey,directoryRow.key,'the curated directory row primes the geometry cache');
 const course={id:'og-stony-ford',name:'Stony Ford Golf Course',city:'Montgomery',state:'NY',postalCode:'10916',location:{latitude:41.49,longitude:-74.25},osmRef:{type:'way',id:382389545},holes:[],tees:[],source:'OpenGolfAPI · FairwayMapper / OpenStreetMap / ODbL-1.0',demo:false};
 const providerRow={key:'course:og-stony-ford',name:course.name,city:course.city,state:course.state,zip:course.postalCode,booking,course,source:'course-api'};
 const layout=fairwayMapperCourseThumbnailLayout(providerRow);assert.equal(layout.directoryKey,providerRow.key,'a cache hit is rebound to the active provider row');
 const tree=s.expand({type:CourseThumbnail,props:{course:providerRow,active:true}});
 const hasType=(node,type)=>!!node&&typeof node==='object'&&(node.type===type||(Array.isArray(node.props?.children)?node.props.children:node.props?.children?[node.props.children]:[]).some(child=>hasType(child,type)));
 assert.equal(tree.props.testID,'course-thumbnail-frame');
 const illustration=tree.props.children.find(node=>node?.props?.testID==='fairwaymapper-hole-thumbnail-1');
 assert.match(illustration?.props.accessibilityLabel,/Hole 1 · approximate OSM vector layout via FairwayMapper/,
  'the offline course frame contains the correct FairwayMapper Hole 1 perspective');
 assert.ok(hasType(tree,'svg'),'the member course card expands to the premium FairwayMapper shaded vector renderer');
});
test('source snapshots contain original OSM feature identities/points and no credential or invented distance targets',()=>{for(const key of ['otterkill','stony-ford']){const raw=fs.readFileSync('soulgolf/fairwaymapper/data/'+key+'.json','utf8'),v=JSON.parse(raw);assert.equal(v.license,'ODbL-1.0');assert.equal(v.sourceURL,'https://api.fairwaymapper.com/api/interpreter');assert.equal(v.features.filter(r=>r.tags.golf==='hole').length,18);assert.ok(v.features.every(r=>r.id>0&&r.points.every(p=>p.length===2&&p.every(Number.isFinite))));assert.doesNotMatch(raw,/fm_[A-Za-z0-9]|AIza|STRACKA|green-front|carryYards/);}});
test('measured native camera replaces initial window estimate, updates resize, deduplicates renders and leaves pans alone',()=>{const {createMeasuredCameraSync}=source().load('soulgolf/satellite/cameraSync.ts'),calls=[],port={animateCamera:(...a)=>calls.push(a)},sync=createMeasuredCameraSync(()=>port),c={center:{latitude:41.45,longitude:-74.22},heading:35,zoom:17,pitch:0,altitude:1000};assert.equal(sync.apply(c,358,600),false);sync.ready();assert.ok(sync.apply(c,358,600));assert.equal(sync.apply({...c,center:{...c.center}},358,600),false);const measured={...c,zoom:16.4};assert.ok(sync.apply(measured,358,320));assert.deepEqual(calls.at(-1),[measured,{duration:0}]);assert.equal(sync.apply(measured,358,320),false);sync.dispose();assert.equal(sync.apply(c,358,600),false);});
test('actual maps1–3 frame tee/path start and end inside real small viewport padding on bothcourses',()=>{const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),dir=new CourseBookingDiscovery({search(){}},{}).directory().courses,{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{orientedHoleViewport}=s.load('soulgolf/satellite/holeViewport.ts');for(const c of dir.filter(c=>['otterkill','stony-ford'].includes(c.booking.key))){const l=fairwayMapperLayout(c,true);for(let n=1;n<=3;n++)for(const [w,h]of [[288,240],[408,320],[398,500]]){const p=l.paths.get(n),v=orientedHoleViewport(p,w,h,'vertical',{left:70,right:30,top:56,bottom:60});assert.ok(v);assert.ok(v.path.every(p=>p.x>=70-1e-5&&p.x<=w-30+1e-5&&p.y>=56-1e-5&&p.y<=h-60+1e-5));assert.ok(v.path[0].y>v.path.at(-1).y);}}});
test('independent licensed directory returns geographically filtered real courses with OpenGolf and all network disabled',async()=>{const s=source(),{MappedCourseDirectory}=s.load('soulgolf/fairwaymapper/directory.ts'),directory=new MappedCourseDirectory(null),saved=global.fetch;global.fetch=()=>{throw Error('NETWORK FORBIDDEN');};try{const origin={latitude:41.47,longitude:-74.27};for(const radiusMiles of [5,10,25,50]){const start=performance.now(),r=await directory.search({near:origin,radiusMiles});assert.ok(performance.now()-start<1000);assert.ok(r.courses.some(c=>/Stony Ford/.test(c.name)));assert.ok(r.courses.length>0);if(radiusMiles>=25)assert.ok(r.courses.length>4);assert.ok(r.courses.every(c=>c.locationSource.includes('mapped course centroid')));const {distanceMeters}=s.load('soulgolf/canonical/src/domain/golf.ts');assert.ok(r.courses.every(c=>distanceMeters(origin,c.location)<=radiusMiles*1609.344));assert.ok(r.courses.every(c=>!c.demo));}const named=await directory.search({name:'Otterkill'});assert.equal(named.courses[0].osmRef.id,296970960);await assert.rejects(directory.search({near:{latitude:34,longitude:-118},radiusMiles:5}),/coverage/);const abort=new AbortController();abort.abort();await assert.rejects(directory.search({name:'Otterkill'},abort.signal),/cancelled/);}finally{global.fetch=saved;}});

test('empty or identical native projection results preserve React state identity rather than causing an update loop',()=>{const {stableCallouts}=source().load('soulgolf/satellite/calloutLayout.ts');let state=[];const original=state;for(let n=0;n<100;n++)state=stableCallouts(state,[]);assert.equal(state,original);const one=[{key:'green',point:{x:1,y:2}}],next=stableCallouts(state,one);assert.equal(next,one);assert.equal(stableCallouts(next,[{key:'green',point:{x:1,y:2}}]),next);assert.notEqual(stableCallouts(next,[{key:'green',point:{x:2,y:2}}]),next);});
test('unrelated source polygons cannot change a selected-hole thumbnail fit and the full actual path remains framed',()=>{const s=source(),{premiumThumbnailModel}=s.load('soulgolf/satellite/thumbnailModel.ts'),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),c=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(c=>c.booking.key==='otterkill'),l=s.load('soulgolf/fairwaymapper/layout.ts').fairwayMapperLayout(c,true);for(const n of [1,2,3]){const a=premiumThumbnailModel(l,n,168,52),context=new Map(l.context);context.set(n,[...context.get(n),{key:'UNRELATED',kind:'water_hazard',rings:[[{latitude:41.43,longitude:-74.26},{latitude:41.49,longitude:-74.26},{latitude:41.49,longitude:-74.19},{latitude:41.43,longitude:-74.19},{latitude:41.43,longitude:-74.26}]]}]);const b=premiumThumbnailModel({...l,context},n,168,52);assert.deepEqual(a.viewport.camera,b.viewport.camera);assert.ok(a.viewport.path.every(p=>p.x>=10-1e-5&&p.x<=158+1e-5&&p.y>=6-1e-5&&p.y<=46+1e-5));}});
test('course selection prefers reviewed artwork and uses a neutral flag for unavailable maps without tile or snapshot access',()=>{const raw=fs.readFileSync('soulgolf/memberCourses/CourseThumbnail.tsx','utf8'),barrel=fs.readFileSync('soulgolf/courseExplorer/courseExplorer.ts','utf8');assert.doesNotMatch(raw,/react-native-maps|takeSnapshot|cacheEnabled|fetch\(/);assert.doesNotMatch(raw,/Sample map|fairwayMapperSampleThumbnailLayout/);assert.match(raw,/course map unavailable/);assert.match(raw,/<RefinedFlag/);assert.doesNotMatch(raw,/<NativeSatelliteSurface/);assert.match(raw,/CourseThumbnail as GeometryCourseThumbnail/);assert.match(raw,/fairwayMapperCourseThumbnailLayout\(course\)/);assert.match(barrel,/export \{CourseThumbnail\}/);assert.match(barrel,/export \{HoleThumbnail\}/);const component=fs.readFileSync('soulgolf/courseExplorer/components/CourseThumbnail.tsx','utf8');assert.match(component,/compileCourseIllustration/);assert.match(component,/map unavailable/);});
test('normal directory cards render mapped course perspective even when the provider has no scorecard rows',()=>{const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),course=s.load('soulgolf/fairwaymapper/layout.ts'),{directoryCourseGeometry}=s.load('soulgolf/courseExplorer/adapters.ts'),{compileCourseIllustration}=s.load('soulgolf/courseExplorer/domain/courseIllustration.ts');for(const key of ['stony-ford','otterkill']){const item=new CourseBookingDiscovery({search(){throw Error('NETWORK FORBIDDEN');}},{}).directory().courses.find(row=>row.booking.key===key),layout=course.fairwayMapperCourseThumbnailLayout(item),mapped=directoryCourseGeometry(item,layout);assert.equal(mapped.holes.length,18);assert.ok(mapped.holes.every(hole=>hole.features.length===1));assert.ok(mapped.holes.every(hole=>hole.par===undefined&&hole.teeYardages===undefined&&hole.targets===undefined));const illustration=compileCourseIllustration(mapped,220,164);assert.ok(illustration);assert.equal(illustration.holeCount,18);assert.match(illustration.attribution,/OpenStreetMap.*ODbL/);assert.match(illustration.svg,/<path/);}});

test('authenticated v2 course overview renders unmapped geometry without inventing a Hole 1 association',async()=>{
 const s=programVisualSource(390,844,undefined,{timers:{setTimeout}}),{parseFairwayMapperThumbnail,loadFairwayMapperThumbnail,clearFairwayMapperThumbnailMemoryForTests}=s.load('soulgolf/fairwaymapper/memberGeometry.ts'),{compileFairwayMapperCourseOverview}=s.load('soulgolf/courseExplorer/domain/courseIllustration.ts');
 clearFairwayMapperThumbnailMemoryForTests();const courseId='PROVIDER-UNSEEN-715532219',osmRef={type:'way',id:715532219},now=Date.now();
 const payload={schemaVersion:'soulgolf.fairwaymapper-course-geometry.v2',courseId,osmRef,sourceSHA256:'a'.repeat(64),sourceURL:'https://api.fairwaymapper.com/api/interpreter',attribution:'© OpenStreetMap contributors · ODbL-1.0',license:'ODbL-1.0',fetchedAt:now-1000,expiresAt:now+60_000,thumbnail:{scope:'course-overview',holeNumber:null,holeOneMapping:'not-mapped',features:[
  {type:'Feature',geometry:{type:'LineString',coordinates:[[-73.8,41.2],[-73.799,41.201],[-73.798,41.202]]},properties:{kind:'hole',sourceId:'way/1',source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'}},
  {type:'Feature',geometry:{type:'Polygon',coordinates:[[[-73.801,41.2],[-73.800,41.2],[-73.800,41.201],[-73.801,41.201],[-73.801,41.2]]]},properties:{kind:'green',sourceId:'way/2',source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'}}
 ]}};
 const parsed=parseFairwayMapperThumbnail(payload,courseId,osmRef,now);assert.equal(parsed.courseId,courseId);assert.deepEqual(parsed.osmRef,osmRef);assert.equal(parsed.scope,'course-overview');assert.equal(parsed.holeNumber,null);assert.equal(parsed.features[0].properties.hole,undefined);
 const rendered=compileFairwayMapperCourseOverview(courseId,parsed.features,220,164,parsed.sourceSHA256);assert.ok(rendered);assert.equal(rendered.holeCount,0,'untagged features remain unnumbered');assert.match(rendered.svg,/<path/);assert.match(rendered.attribution,/OpenStreetMap.*ODbL/);
 assert.equal(parseFairwayMapperThumbnail({...payload,osmRef:{type:'way',id:99}},courseId,osmRef,now),null,'a different OSM identity cannot borrow geometry');
 const discoveryReceipt={algorithm:'ECDSA-SHA256',payloadBase64:'cGF5bG9hZA==',signatureBase64:'c2lnbmF0dXJl'},discovery={schemaVersion:'soulgolf.member-course-discovery.v2',candidates:[{publicId:courseId,name:'New Valley Golf',countryCode:'US'}],suggestedPublicId:courseId,discoveryReceipt,expiresAt:now+120_000,providerCredits:0,providerRequests:1,paidRequestsAuthorized:0};const course={key:'stracka:'+courseId,name:'New Valley Golf',city:'',state:'',countryCode:'US',source:'course-api',course:{id:courseId,name:'New Valley Golf',countryCode:'US',memberCourseDiscovery:discovery}};let request;const response=await loadFairwayMapperThumbnail({origin:'https://golf-dev.soulanova.com',publishableKey:'sb_publishable_abcdefghij',accessToken:'jwt',course,expectedPublicId:courseId,binding:{publicId:courseId,receipt:discoveryReceipt,expiresAt:discovery.expiresAt},now:()=>now,fetcher:async(url,init)=>{assert.doesNotMatch(String(url),/\/v2\/course-discovery$/);request={url,init};return new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}});}});
 assert.equal(response.scope,'course-overview');assert.equal(request.url,'https://golf-dev.soulanova.com/session5/fairwaymapper/course-geometry');assert.equal(request.init.headers.authorization,'Bearer jwt');assert.deepEqual(JSON.parse(request.init.body),{courseId,discoveryReceipt});
});
test('receipt-bound FairwayMapper Hole 1 geometry remains in the selected map after STRACKA attaches scorecard facts',()=>{
 const s=source(),{parseFairwayMapperThumbnail}=s.load('soulgolf/fairwaymapper/memberGeometry.ts'),{fairwayMapperMemberGeometryLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{preserveVerifiedCourseGeometry}=s.load('soulgolf/satellite/ownerExportLayout.ts');
 const courseId='PROVIDER-UNSEEN-715532219',course={key:'stracka:'+courseId,name:'New Valley Golf',source:'course-api',course:{id:courseId}},now=Date.now();
 const payload={schemaVersion:'soulgolf.fairwaymapper-course-geometry.v2',courseId,osmRef:{type:'way',id:715532219},sourceSHA256:'b'.repeat(64),sourceURL:'https://api.fairwaymapper.com/api/interpreter',attribution:'© OpenStreetMap contributors · ODbL-1.0',license:'ODbL-1.0',fetchedAt:now-1000,expiresAt:now+60_000,thumbnail:{scope:'hole-one',holeNumber:1,holeOneMapping:'unique',features:[{type:'Feature',geometry:{type:'LineString',coordinates:[[-73.8,41.2],[-73.799,41.201],[-73.798,41.202]]},properties:{kind:'hole',hole:1,sourceId:'way/1',source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'}}]}};
 const geometry=parseFairwayMapperThumbnail(payload,courseId,payload.osmRef,now),layout=fairwayMapperMemberGeometryLayout(course,geometry,now);assert.ok(layout);assert.deepEqual(layout.holeNumbers,[1]);assert.equal(layout.paths.get(1).length,3);assert.match(layout.attribution,/OpenStreetMap.*ODbL/);
 // Attaching a valid scorecard can add par/tee facts while the STRACKA cache
 // has no playing-line chain. The verified independent geometry stays visible.
 const attachedScorecard={publicId:courseId,holeNumber:1,par:5,chains:[]};assert.equal(attachedScorecard.par,5);
 const displayed=preserveVerifiedCourseGeometry(attachedScorecard.chains,[],layout,1);assert.equal(displayed.length,1);assert.equal(displayed[0].kind,'FairwayMapper');assert.deepEqual(displayed[0].points,layout.paths.get(1));
 const providerPath=[{key:'stracka:fairway:1',kind:'FairwayTrace',points:[{latitude:41.2,longitude:-73.8},{latitude:41.201,longitude:-73.799}]}];assert.deepEqual(preserveVerifiedCourseGeometry(providerPath,[],layout,1),providerPath,'provider playing geometry remains authoritative when present');
 const directoryCourse={...course,course:{...course.course,id:'directory-only'}};
 const laterHole={...geometry.features[0],properties:{...geometry.features[0].properties,hole:2}};
 const fullGeometry=parseFairwayMapperThumbnail({...payload,features:[...geometry.features,laterHole]},courseId,payload.osmRef,now);
 assert.equal(fairwayMapperMemberGeometryLayout(directoryCourse,fullGeometry,now),null);
 assert.deepEqual(fairwayMapperMemberGeometryLayout(directoryCourse,fullGeometry,now,courseId)?.holeNumbers,[1,2]);
 assert.equal(fairwayMapperMemberGeometryLayout(course,{...geometry,courseId:'OTHER'},now),null,'geometry cannot cross provider course identity');assert.equal(fairwayMapperMemberGeometryLayout(course,{...geometry,expiresAt:now},now),null,'expired geometry cannot be rendered');
});
test('actual multipolygon fairways retain source outer/inner groups and appear in the shared renderer',()=>{const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),dir=new CourseBookingDiscovery({search(){}},{}).directory().courses,{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts');let count=0;for(const key of ['otterkill','stony-ford']){const raw=JSON.parse(fs.readFileSync('soulgolf/fairwaymapper/data/'+key+'.json')),relations=raw.features.filter(r=>r.type==='relation');count+=relations.length;assert.ok(relations.length>0);for(const row of relations){assert.equal(row.rings.length,row.sourceMembers.length);assert.equal(row.sourceMembers[0].role,'outer');assert.ok(row.sourceMembers.slice(1).every(m=>m.role==='inner'));for(const ring of row.rings)assert.deepEqual(ring[0],ring.at(-1));assert.deepEqual(row.points,row.rings[0]);}const layout=fairwayMapperLayout(dir.find(c=>c.booking.key===key),true);assert.ok([...layout.context.values()].some(shapes=>shapes.some(v=>v.key.startsWith('relation/')&&v.kind==='fairway'&&v.rings.length>1)));}assert.equal(count,30);});

test('owner-approved mapped surfaces are subtle geographic highlights only; no STRACKA traces or malformed polygons acquire fill permission',()=>{const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),c=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(c=>c.booking.key==='otterkill'),l=s.load('soulgolf/fairwaymapper/layout.ts').fairwayMapperLayout(c,true),{mappedHighlightSet}=s.load('soulgolf/satellite/mappedHighlights.ts');for(const n of [1,2,3]){const set=mappedHighlightSet(l,n);assert.equal(set.source,'FairwayMapper / OpenStreetMap');assert.ok(set.surfaces.length);assert.ok(set.surfaces.every(v=>['green','fairway'].includes(v.kind)));for(const surface of set.surfaces){const original=l.context.get(n).find(v=>v.key===surface.key);assert.deepEqual(surface.rings,original.rings);}}assert.equal(mappedHighlightSet({...l,kind:'owner-osm-layout'},1),null);assert.equal(mappedHighlightSet({...l,sourceURL:'https://stracka.invalid'},1),null);assert.equal(mappedHighlightSet({...l,sourceHash:''},1),null);const bad={...l,context:new Map([[1,[{key:'bad',kind:'green',rings:[[{latitude:NaN,longitude:0}]]}]]])};assert.equal(mappedHighlightSet(bad,1),null);const raw=fs.readFileSync('soulgolf/satellite/SatelliteCourseScreen.tsx','utf8');assert.doesNotMatch(raw,/mapped-path|osm-playing-path-|label:'Hole '/);assert.match(raw,/holeDistanceRows\(complete,ranges,hazardLabels\)/);});
test('native OSM surface highlight keeps source inner rings and does not duplicate playing paths',()=>{const s=source(),{MappedSurfaceHighlight}=s.load('soulgolf/satellite/MappedSurfaceHighlight.tsx'),outer=[{latitude:41.45,longitude:-74.2},{latitude:41.451,longitude:-74.2},{latitude:41.451,longitude:-74.201},{latitude:41.45,longitude:-74.2}],inner=outer.map(p=>({...p})),highlight={source:'FairwayMapper / OpenStreetMap',sourceHash:'original',surfaces:[{key:'relation/1',kind:'fairway',rings:[outer,inner]}]};const tree=s.expand({type:MappedSurfaceHighlight,props:{source:highlight}}),walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'?[n,...walk(n.props?.children)]:[],nodes=walk(tree),p=nodes.find(n=>n.type==='NativeGooglePolygon');assert.deepEqual(p.props.coordinates,outer);assert.deepEqual(p.props.holes,[inner]);assert.equal(p.props.fillColor,'#82AF7824');assert.ok(!nodes.some(n=>n.type==='NativeGooglePolyline'));assert.equal(s.expand({type:MappedSurfaceHighlight,props:{source:{...highlight,source:'STRACKA_INTERNAL'}}}),null);});
test('tall satellite maps fit the whole attributed hole image and retain tee-to-green orientation',()=>{
 const s=source(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts');
 const course=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(c=>c.booking.key==='otterkill');
 const layout=s.load('soulgolf/fairwaymapper/layout.ts').fairwayMapperLayout(course,true);
 const {ownerLayoutCamera}=s.load('soulgolf/satellite/ownerExportLayout.ts');
 const {mappedHighlightSet,mappedHoleFocusRings}=s.load('soulgolf/satellite/mappedHighlights.ts');
 const {orientedHoleViewport}=s.load('soulgolf/satellite/holeViewport.ts');
 const padding={left:22,right:22,top:18,bottom:24};
 for(const number of [1,2,3]){
  const path=layout.paths.get(number);
  const extent=mappedHoleFocusRings(layout,number,mappedHighlightSet(layout,number))[0];
  const w=320,h=522;
  const fit=orientedHoleViewport(path,w,h,'vertical',padding,extent);
  const compact=orientedHoleViewport(path,w,340,'vertical',padding,extent);
  assert.deepEqual(ownerLayoutCamera(layout,number,w,h,false,extent),fit.camera);
  assert.ok(fit.camera.zoom>compact.camera.zoom);
  assert.ok(fit.path[0].y>fit.path.at(-1).y);
  for(const point of [...path,...extent].map(fit.project)){
   assert.ok(point.x>=22-1e-5&&point.x<=w-22+1e-5&&point.y>=18-1e-5&&point.y<=h-24+1e-5);
  }
 }
});
test('premium green and golfer callouts use only verified available ranges; preview or missing distance never creates a golfer yardage',()=>{const {holeMapLabels}=source().load('soulgolf/satellite/holeLabels.ts'),p={latitude:41.45,longitude:-74.22},h={targets:[{role:'green-back',point:p},{role:'green-center',point:p},{role:'green-front',point:p}],tee:p},r=[{role:'green-back',yards:120},{role:'green-center',yards:110},{role:'green-front',yards:100}],live=holeMapLabels(h,r,false,p);assert.deepEqual(live.find(l=>l.key==='green').rows,[{label:'Back',yards:120},{label:'Center',yards:110},{label:'Front',yards:100}]);assert.equal(live.find(l=>l.key==='golfer-remaining').yards,110);assert.equal(live.find(l=>l.key==='golfer-remaining').point,p);assert.ok(!live.some(l=>/hole|bunker|water|carry/.test(l.key)));assert.ok(!holeMapLabels(h,r,true,p).some(l=>l.variant==='position'));assert.ok(!holeMapLabels(h,[],false,p).some(l=>l.variant==='position'));assert.deepEqual(holeMapLabels(null,r,false,p),[]);});


test('full course geometry survives a hole-one thumbnail response and matches the selected provider identity',()=>{
 const s=source(),{parseFairwayMapperThumbnail}=s.load('soulgolf/fairwaymapper/memberGeometry.ts'),{fairwayMapperMemberGeometryLayout}=s.load('soulgolf/fairwaymapper/layout.ts');
 const courseId='SYNTHETIC-PUBLIC-ID',now=Date.now(),course={key:'directory:fixture',name:'Fixture',source:'verified-directory',course:{id:'UNRELATED-DIRECTORY-ID'}};
 const lines=Array.from({length:18},(_,i)=>({type:'Feature',geometry:{type:'LineString',coordinates:[[-73.8+i*.001,41.2],[-73.799+i*.001,41.201]]},properties:{kind:'hole',hole:i+1,sourceId:'way/'+i,source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'}}));
 const payload={schemaVersion:'soulgolf.fairwaymapper-course-geometry.v2',courseId,osmRef:{type:'way',id:123},sourceSHA256:'b'.repeat(64),sourceURL:'https://api.fairwaymapper.com/api/interpreter',attribution:'© OpenStreetMap contributors · ODbL-1.0',license:'ODbL-1.0',fetchedAt:now-1000,expiresAt:now+60_000,features:lines,thumbnail:{scope:'hole-one',holeNumber:1,holeOneMapping:'unique',features:[lines[0]]}};
 const parsed=parseFairwayMapperThumbnail(payload,courseId,payload.osmRef,now);assert.equal(parsed.features.length,1);assert.equal(parsed.courseFeatures.length,18);
 const layout=fairwayMapperMemberGeometryLayout(course,parsed,now,courseId);assert.deepEqual(layout.holeNumbers,Array.from({length:18},(_,i)=>i+1));
 assert.equal(fairwayMapperMemberGeometryLayout(course,parsed,now,'OTHER-PROVIDER-ID'),null);
 assert.equal(parseFairwayMapperThumbnail({...payload,features:[{...lines[0],properties:{...lines[0].properties,license:'UNKNOWN'}}]},courseId,payload.osmRef,now),null);
});

test('passive thumbnails do not spend a signed discovery slot and selected geometry reuses its receipt',async()=>{
 const s=programVisualSource(390,844,undefined,{timers:{setTimeout}});
 const {loadFairwayMapperThumbnail}=s.load('soulgolf/fairwaymapper/memberGeometry.ts');
 const now=Date.now(),publicId='SYNTHETIC-GEOMETRY-ID';
 const course={key:'directory-fixture',name:'Synthetic course',countryCode:'US',source:'verified-directory'};
 const calls=[],receipt={algorithm:'ECDSA-SHA256',payloadBase64:'cGF5bG9hZA==',signatureBase64:'c2lnbmF0dXJl'};
 const request={course,memberId:'test-member',origin:'https://gateway.example.test',publishableKey:'sb_publishable_abcdefghij',accessToken:'fixture',now:()=>now,
   fetcher:async(url,init)=>{calls.push([String(url),JSON.parse(init.body)]);return new Response('{}',{status:404});}};
 assert.equal(await loadFairwayMapperThumbnail(request),null);
 assert.deepEqual(calls,[]);
 await loadFairwayMapperThumbnail({...request,binding:{publicId,receipt,expiresAt:now+60_000}});
 assert.deepEqual(calls,[['https://gateway.example.test/session5/fairwaymapper/course-geometry',{courseId:publicId,discoveryReceipt:receipt}]]);
});

test('mapped public cards fetch exact Hole 1 geometry without signed discovery',async()=>{
 const s=programVisualSource(390,844,undefined,{timers:{setTimeout}});
 const {loadFairwayMapperThumbnail}=s.load('soulgolf/fairwaymapper/memberGeometry.ts');
 const now=Date.now();
 for(const [index,type] of ['way','relation'].entries()){
  const osmRef={type,id:990034+index},courseId='directory-fixture-'+index;
  const id=index===0?32101:courseId;
  const course={key:courseId,name:'Mapped fixture '+index,countryCode:'US',source:'course-api',course:{id,osmRef}};
  const features=[{type:'Feature',geometry:{type:'LineString',coordinates:[[-74,41],[-74.001,41.001]]},properties:{kind:'hole',hole:1,source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'}}];
  const payload={schemaVersion:'soulgolf.fairwaymapper-course-geometry.v2',courseId:String(id),osmRef,sourceSHA256:'a'.repeat(64),sourceURL:'https://api.fairwaymapper.com/api/interpreter',attribution:'© OpenStreetMap contributors',license:'ODbL-1.0',fetchedAt:now-1000,expiresAt:now+60_000,thumbnail:{scope:'hole-one',holeNumber:1,holeOneMapping:'unique',features}};
  let calls=0;
  const outcome=await loadFairwayMapperThumbnail({course,origin:'https://gateway.example.test',publishableKey:'sb_publishable_abcdefghij',accessToken:'fixture',
   now:()=>now,fetcher:async(url,init)=>{calls++;assert.match(String(url),/\/fairwaymapper\/course-geometry$/);assert.deepEqual(JSON.parse(init.body),{courseId:String(id),osmRef});return new Response(JSON.stringify(payload));}});
  assert.equal(calls,1);
  assert.equal(outcome.directoryBound,true);
  assert.equal(outcome.holeNumber,1);
 }
});

test('geometry records the same attempt ID and never retries discovery on a locality denial',async()=>{
 const s=programVisualSource(390,844,undefined,{timers:{setTimeout}});
 const {loadFairwayMapperThumbnail}=s.load('soulgolf/fairwaymapper/memberGeometry.ts');
 const now=Date.now(),id='SYNTHETIC-GEOMETRY-REJECTION',events=[],requests=[];
 const result=await loadFairwayMapperThumbnail({
  origin:'https://gateway.example.test',publishableKey:'sb_publishable_abcdefghij',accessToken:'fixture',expectedPublicId:id,
  course:{key:'public-fixture',name:'Synthetic course',source:'verified-directory'},
  binding:{publicId:id,expiresAt:now+60_000,receipt:{algorithm:'ECDSA-SHA256',payloadBase64:'YQ==',signatureBase64:'Yg=='}},
  now:()=>now,diagnostic:(...event)=>events.push(event),
  fetcher:async(url,init)=>{requests.push([String(url),init.headers['x-soulgolf-geometry-attempt']]);return new Response(JSON.stringify({error:'COURSE_DISCOVERY_LOCALITY_UNVERIFIED'}),{status:403});},
 });
 assert.equal(result,null);
 assert.deepEqual(requests,[['https://gateway.example.test/session5/fairwaymapper/course-geometry',events[0][2].attemptId]]);
 assert.deepEqual(events.map(([stage,code,details])=>[stage,code,details.httpStatus]),[
  ['course_geometry_started','geometry_receipt_request',undefined],
  ['course_geometry_failed','course_discovery_locality_unverified',403],
 ]);
 assert.equal(events[0][2].attemptId,events[1][2].attemptId);
});

test('verified cached Resume restores Stony Ford Hole 18 FairwayMapper geometry without a booking on the saved row',()=>{
 const {fairwayMapperLayout,fairwayMapperResumedLayout}=source().load('soulgolf/fairwaymapper/layout.ts');
 const publicId='2XS4FGGP';
 const course={key:'saved-course:'+publicId,source:'course-api',name:'Stony Ford Golf Course',city:'',state:'',
  course:{id:publicId,name:'Stony Ford Golf Course',city:'',state:'',holes:[],tees:[],source:'STRACKA-free-discovery',demo:false}};
 assert.equal(fairwayMapperLayout(course),null);
 const layout=fairwayMapperResumedLayout(course,publicId);
 assert.equal(layout.directoryKey,course.key);
 assert.equal(layout.kind,'fairwaymapper-osm');
 assert.equal(layout.paths.get(18).length,3);
 assert.equal(fairwayMapperResumedLayout(course,'2FYFPX7Z'),null);
 assert.equal(fairwayMapperResumedLayout({...course,key:'unverified-row'},publicId),null);
});

test('Watch thumbnail uses the verified active hole path and context within the payload budget',()=>{
 const s=source();
 const {fairwayMapperResumedLayout,fairwayMapperActiveHoleThumbnail}=s.load('soulgolf/fairwaymapper/layout.ts');
 const {buildMemberCourseV2HoleProjection}=s.load('soulgolf/memberCourseV2HoleProjection.ts');
 const publicId='2XS4FGGP',course={key:'saved-course:'+publicId,source:'course-api',name:'Stony Ford Golf Course',city:'',state:'',course:{id:publicId,demo:false}};
 const layout=fairwayMapperResumedLayout(course,publicId);
 const thumbnail=fairwayMapperActiveHoleThumbnail(layout,publicId,18,Date.now()+10000);
 assert.equal(thumbnail.features[0].geometry.type,'LineString');
 assert.ok(thumbnail.features.every(f=>f.properties.hole===18));
 const view={publicId,holeNumber:18,holeId:9018,courseName:course.name,par:4,allocation:16,cardDistance:293,tee:null,approach:null,green:null,chains:[]};
 const projection=buildMemberCourseV2HoleProjection(view,'White',thumbnail);
 assert.equal(projection.fairwayMapperThumbnail.holeNumber,18);
 assert.ok(projection.fairwayMapperThumbnail.shapes.length>1);
 assert.ok(Buffer.byteLength(JSON.stringify(projection))<48000);
 assert.equal(buildMemberCourseV2HoleProjection({...view,holeNumber:17},'White',thumbnail).fairwayMapperThumbnail,undefined);
});

test('Watch Hole 2 can use reviewed artwork after verified selection from a plain search row',()=>{
 const {fairwayMapperLayout,fairwayMapperVerifiedCourseLayout,fairwayMapperActiveHoleThumbnail}=source().load('soulgolf/fairwaymapper/layout.ts');
 const publicId='2XS4FGGP';
 const course={key:'search-result',source:'course-api',name:'Stony Ford Golf Course',city:'',state:'',course:{id:publicId,demo:false}};
 assert.equal(fairwayMapperLayout(course),null);
 const layout=fairwayMapperVerifiedCourseLayout(course,publicId);
 assert.equal(layout.directoryKey,course.key);
 const thumbnail=fairwayMapperActiveHoleThumbnail(layout,publicId,2,Date.now()+10000);
 assert.deepEqual(thumbnail.features[0].geometry.coordinates,Array.from(layout.paths.get(2),p=>[p.longitude,p.latitude]));
 assert.deepEqual(fairwayMapperVerifiedCourseLayout(null,publicId).paths.get(2),layout.paths.get(2));
 assert.equal(fairwayMapperVerifiedCourseLayout(course,'unknown-course'),null);
});

test('Stony Ford Hole 2 keeps its FairwayMapper map when provider outlines and artwork exceed the Watch budget',()=>{
 const s=source(),{fairwayMapperVerifiedCourseLayout,fairwayMapperActiveHoleThumbnail}=s.load('soulgolf/fairwaymapper/layout.ts');
 const {buildMemberCourseV2HoleProjection}=s.load('soulgolf/memberCourseV2HoleProjection.ts');
 const publicId='2XS4FGGP',layout=fairwayMapperVerifiedCourseLayout(null,publicId);
 const map=fairwayMapperActiveHoleThumbnail(layout,publicId,2,Date.now()+10000);
 const chains=Array.from({length:6},(_,i)=>({key:i+':0',kind:'FairwayTrace',
  points:Array.from({length:128},(_,j)=>({latitude:41.46+j*0.00000127,longitude:-74.27+i*0.00000193+j*0.00000141}))}));
 const view={publicId,holeNumber:2,holeId:9002,courseName:'Stony Ford Golf Course',par:4,allocation:5,cardDistance:328,tee:null,approach:null,green:null,chains};
 const outlines=buildMemberCourseV2HoleProjection(view,'White');
 assert.equal(outlines.chains.length,chains.length);
 const projected=buildMemberCourseV2HoleProjection(view,'White',map);
 assert.equal(projected.fairwayMapperThumbnail.holeNumber,2);
 assert.equal(projected.chainDetail,'omitted-size');
 assert.equal(projected.chains.length,0);
 assert.equal(projected.publishedDistance,328);
 assert.ok(Buffer.byteLength(JSON.stringify(projected))<=44000);
});

test('portrait course thumbnails draw the verified tee-to-green path vertically',()=>{
 const {premiumThumbnailModel}=source().load('soulgolf/satellite/thumbnailModel.ts');
 const path=[{latitude:41.45,longitude:-74.25},{latitude:41.45,longitude:-74.248}];
 const layout={paths:new Map([[1,path]])};
 const {viewport}=premiumThumbnailModel(layout,1,80,104);
 const [tee,green]=viewport.path;
 assert.ok(tee.y>green.y,'tee appears below the green');
 assert.ok(Math.abs(tee.x-green.x)<1,'the hole fills the portrait axis instead of lying sideways');
});


test('verified alternate postal addresses can match the same tee card without accepting unrelated localities',()=>{
 const s=source();
 const {bookingLinks}=s.load('soulgolf/canonical/src/data/teeTimes/bookingLinks.ts');
 const {matchGolfbertCourse}=s.load('soulgolf/satellite/golfbertPreview.ts');
 const booking=bookingLinks.find(item=>item.key==='stony-ford');
 const course={name:booking.name,city:booking.city,state:booking.state,zip:booking.zip,booking,source:'verified-directory'};
 const listed={id:99,label:'Stony Ford',city:'Montgomery',state:'New York',zip:'12549-2439'};
 assert.equal(matchGolfbertCourse(course,[listed]),listed);
 assert.equal(matchGolfbertCourse(course,[{...listed,city:'Another town'}]),undefined);
 assert.equal(matchGolfbertCourse(course,[{...listed,zip:'99999'}]),undefined);
 assert.equal(matchGolfbertCourse(course,[listed,{...listed,id:100}]),undefined);
 const unrelated={...course,name:'Oak Creek Golf Course',city:'Evergreen',zip:'12345',booking:undefined};
 assert.equal(matchGolfbertCourse(unrelated,[{id:101,label:'Oak Creek',city:'Evergreen',state:'NY',zip:'12345'}])?.id,101);
});


test('Pinehills matches the reordered Golfbert listing without selecting another Myrtlewood layout',()=>{
 const {matchGolfbertCourse}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const course={name:'Pinehills At Myrtlewood Golf Club',city:'Myrtle Beach',state:'SC',zip:'29577'};
 const pinehills={id:1,label:'Myrtlewood Golf Club (Pinehills course)',city:'Myrtle Beach',state:'SC',zip:'29577'};
 const palmetto={...pinehills,id:2,label:'Myrtlewood Golf Club (Palmetto course)'};
 assert.equal(matchGolfbertCourse(course,[palmetto,pinehills]),pinehills);
 assert.equal(matchGolfbertCourse(course,[palmetto]),undefined);
 assert.equal(matchGolfbertCourse(course,[pinehills,{...pinehills,id:3}]),undefined);
});


test('A facility listing and individual nines cannot stand in for a selected combined layout',()=>{
 const {matchGolfbertCourse}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const course={name:'River Oaks Golf Club North South Course',city:'Riverside',state:'NJ',zip:'08075'};
 const candidate=(id,label)=>({id,label,city:course.city,state:course.state,zip:course.zip});
 const unrelated=[candidate(1,'River Oaks Golf Club'),candidate(2,'River Oaks Golf Club (North)'),candidate(3,'River Oaks Golf Club (South)')];
 assert.equal(matchGolfbertCourse(course,unrelated),undefined);
 const combined=candidate(4,'River Oaks Golf Course (North / South)');
 assert.equal(matchGolfbertCourse(course,[...unrelated,combined]),combined);
 assert.equal(matchGolfbertCourse(course,[candidate(5,'River Oaks Golf Course (South / North)')]),undefined);
});

test('Myrtlewood facility results offer separately named layouts without matching an unrelated locality',()=>{
 const {golfbertFacilityLayouts,matchGolfbertCourse}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const course={name:'Myrtlewood Golf Club',city:'Myrtle Beach',state:'SC',zip:'29577'};
 const pinehills={id:1,label:'Myrtlewood Golf Club (Pinehills course)',city:course.city,state:course.state,zip:course.zip};
 const palmetto={...pinehills,id:2,label:'Myrtlewood Golf Club (Palmetto course)'};
 const other={...pinehills,id:3,zip:'99999'};
 assert.equal(matchGolfbertCourse(course,[pinehills,palmetto]),undefined);
 assert.deepEqual(golfbertFacilityLayouts(course,[pinehills,palmetto,other]).map(row=>row.id),[1,2]);
 assert.equal(golfbertFacilityLayouts({...course,name:'Myrtlewood Golf Club Pinehills'},[pinehills,palmetto]).length,0);
});

test('Great Gorge can show the verified components of a selected pair without constructing a combined card',()=>{
 const {golfbertPairSearch,golfbertPairComponents}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const course={name:'Great Gorge Golf Club Quarry Rail Course',city:'McAfee',state:'NJ'};
 const layout=(id,name)=>({id,label:'Great Gorge Golf Course ('+name+')',city:'Mc Afee',state:'NJ',zip:'07428'});
 const pair=golfbertPairSearch(course.name);
 assert.equal(pair.facility,'Great Gorge Golf Club');
 assert.deepEqual(golfbertPairComponents(course,[layout(1,'Lake'),layout(2,'Rail'),layout(3,'Quarry')],pair).map(row=>row.id),[3,2]);
 assert.deepEqual(golfbertPairComponents(course,[layout(2,'Rail'),layout(4,'Rail')],pair).map(row=>row.id),[]);
});

test('Apple Greens rotations resolve in their published order and reuse only their own mapped nines',()=>{
 const src=source();
 const {golfbertPairSearch,golfbertPairComponents,matchGolfbertCourse,pairMapForHole}=src.load('soulgolf/satellite/golfbertPreview.ts');
 const {courseLayoutName}=src.load('soulgolf/memberCourses/courseSearchGroups.ts');
 const course={name:'One East Course At Apple Greens Golf Course',city:'Highland',state:'NY',zip:'12528'};
 const layout=(id,name)=>({id,label:'Apple Greens Golf Course ('+name+')',city:'Highland',state:'NY',zip:'12528'});
 const east=layout(1,'East'),one=layout(2,'One'),two=layout(3,'Two');
 const pair=golfbertPairSearch(course.name);
 assert.deepEqual(pair,{facility:'Apple Greens Golf Course',names:['One','East']});
 assert.deepEqual(courseLayoutName(course.name),pair);
 assert.deepEqual(courseLayoutName('One Two Course At Apple Greens Golf Course')?.names,['One','Two']);
 assert.deepEqual(courseLayoutName('Pine Hills Course At Example Golf Club')?.names,['Pine Hills']);
 assert.deepEqual(golfbertPairComponents(course,[east,two,one],pair),[one,east]);
 assert.deepEqual(golfbertPairComponents(course,[east,two],pair),[east]);
 assert.equal(matchGolfbertCourse(course,[layout(4,'East / One'),layout(5,'One / East')])?.id,5);
 const eastSource={id:east.id,label:east.label,teeOffset:9};
 assert.equal(pairMapForHole([eastSource],1),undefined);
 assert.deepEqual(pairMapForHole([eastSource],10),{...eastSource,hole:1});
});

test('identical Golfbert records use the only complete tee-card listing',()=>{
 const {preferGolfbertRecordWithTeeCards}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const course={id:13084,label:'Otterkill Golf & Country Club',city:'Campbell Hall',state:'NY',zip:'10916'};
 const maps={course,cards:[]};
 const complete={course:{...course,id:13931},cards:[{courseId:'golfbert-preview-13931',
  courseName:course.label,teeName:'White',holes:Array.from({length:18},(_,index)=>({
   number:index+1,par:index===0?5:4,yards:index===0?536:389,
  }))}]};
 assert.deepEqual(preferGolfbertRecordWithTeeCards([maps,complete]),[complete]);
 assert.deepEqual(preferGolfbertRecordWithTeeCards([complete,maps]),[complete]);

 const unresolved={...maps,cards:null};
 const otherLayout={...maps,course:{...course,label:course.label+' (East)'}};
 const otherCity={...maps,course:{...course,city:'Another city'}};
 const otherCard={...maps,cards:[{...complete.cards[0],courseId:'golfbert-preview-13084'}]};
 for(const other of [unresolved,otherLayout,otherCity,otherCard]){
  assert.deepEqual(preferGolfbertRecordWithTeeCards([other,complete]),[other,complete]);
 }
 assert.deepEqual(preferGolfbertRecordWithTeeCards([maps]),[maps]);
});

test('Otterkill native hole-list thumbnails fit the entire path upright in portrait',
()=>{
 const src=source();
 const {CourseBookingDiscovery}=src.load('soulgolf/canonical/src/data/teeTimes/discovery.ts');
 const {fairwayMapperLayout}=src.load('soulgolf/fairwaymapper/layout.ts');
 const {ownerLayoutCamera}=src.load('soulgolf/satellite/ownerExportLayout.ts');
 const {orientedHoleViewport}=src.load('soulgolf/satellite/holeViewport.ts');
 const course=new CourseBookingDiscovery({search(){}},{}).directory().courses
  .find(row=>row.booking.key==='otterkill');
 const layout=fairwayMapperLayout(course);
 assert.equal(layout.holeNumbers.length,18);
 const padding={left:10,right:10,top:10,bottom:14};
 for(const [hole,path] of layout.paths){
  for(const [width,height] of [[61,79],[74,96],[132,72]]){
   const portrait=height>width;
   const expected=orientedHoleViewport(path,width,height,portrait?'vertical':'horizontal',padding);
   assert.deepEqual(ownerLayoutCamera(layout,hole,width,height,true),expected.camera);
   const [tee,green]=[expected.path[0],expected.path.at(-1)];
   if(portrait){
    assert.ok(tee.y>green.y);
    assert.ok(Math.abs(tee.x-green.x)<1e-5);
   }
   assert.ok(expected.path.every(({x,y})=>x>=10-1e-5&&x<=width-10+1e-5&&
    y>=10-1e-5&&y<=height-14+1e-5));
  }
 }
});

test('mapped fallback renders a hole row with a real thumbnail and stays tappable without a tee card',()=>{
 const layout={id:24287,label:'Great Gorge Golf Course (Lake)'};
 const tee={latitude:41.20,longitude:-74.50};
 const green={latitude:41.203,longitude:-74.501};
 const src=programVisualSource(390,844,undefined,{initialStates:{GolfbertMappedHoles:{
  0:[1,2],5:{1:{tee,green,polygons:[{key:"Green0",points:[green,
   {latitude:41.2031,longitude:-74.5011},{latitude:41.2031,longitude:-74.5009}]}]}},
 }}});
 const {GolfbertMappedHoles}=src.load('soulgolf/satellite/GolfbertMappedHoles.tsx');
 let scoreRequest;
 const props={layout,knownCards:[],previewCache:new Map(),sessionCurrent:()=>true,onClose(){},
  renderScoring:request=>{scoreRequest=request;return null;}};
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const render=()=>all(src.expand({type:GolfbertMappedHoles,props}));
 const rows=render();
 assert.equal(rows.filter(node=>node.type==='Pressable'&&/^Open Hole/.test(node.props.accessibilityLabel??'')).length,2);
 assert.ok(rows.some(node=>node.props?.accessibilityLabel==='Hole 1 map thumbnail · Golfbert'));
 assert.ok(rows.some(node=>node.props?.accessibilityLabel==='Open Hole 2 to view its map'));
 rows.find(node=>node.props?.accessibilityLabel==='Open Hole 1').props.onPress();
 assert.ok(render().some(node=>node.type==='Text'&&node.props.children.includes('Par and tee yardage unavailable')));
 const actions=()=>all(render().find(node=>node.props?.testID==='hole-map-actions'));
 assert.equal(actions().find(node=>node.props?.accessibilityLabel==='Previous hole').props.disabled,true);
 actions().find(node=>node.props?.accessibilityLabel==='Next hole').props.onPress();
 assert.equal(actions().find(node=>node.props?.accessibilityLabel==='Next hole').props.disabled,true);
 actions().find(node=>node.props?.accessibilityLabel==='Previous hole').props.onPress();
 actions().find(node=>node.props?.accessibilityLabel==='Score manually').props.onPress();
 render();
 assert.deepEqual(scoreRequest,{card:undefined,courseName:layout.label,hole:1,holeCount:9});
});


test('a mapped component uses its own nine-hole tee card and preserves the order of an exact pair card',()=>{
 const layout={id:201,label:'Test Course (East)',teeOffset:9,standalone:true};
 const makeCard=(teeName,count,yards)=>({
  courseId:'golfbert-preview-201',courseName:layout.label,teeName,
  holes:Array.from({length:count},(_,i)=>({number:i+1,par:4,yards:yards+i,strokeIndex:i+1})),
 });
 const src=programVisualSource(390,844,undefined,{initialStates:{GolfbertMappedHoles:{
  0:[1,2],
 }}});
 const {GolfbertMappedHoles}=src.load('soulgolf/satellite/GolfbertMappedHoles.tsx');
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const standalone=[makeCard('Blue',9,420),makeCard('White',9,400)];
 const previewCache=new Map();
 let scoreRequest;
 const render=teeCard=>all(src.expand({type:GolfbertMappedHoles,props:{
  layout,teeCard,teeConfirmed:!!teeCard,knownCards:standalone,previewCache,sessionCurrent:()=>true,onClose(){},
  renderScoring:request=>{scoreRequest=request;return null;},
 }}));
 const hasText=(nodes,text)=>nodes.some(node=>node.type==='Text'&&node.props.children.join('')===text);
 const mappedRows=render();
 assert.ok(hasText(mappedRows,'Par 4 · 420 yd · Hcp 1'));
 assert.ok(mappedRows.some(node=>node.props?.accessibilityLabel==='Open Hole 9'),
  'a partial map index must not hide holes with verified tee-card rows');
 render().find(node=>node.props?.accessibilityLabel==='White tee').props.onPress();
 assert.ok(hasText(render(),'Par 4 · 400 yd · Hcp 1'));
 const pairCard=makeCard('Gold',18,450);
 assert.ok(hasText(render(pairCard),'Par 4 · 459 yd · Hcp 10'));
 render(pairCard).find(node=>node.props?.accessibilityLabel==='Open Hole 1').props.onPress();
 render(pairCard).find(node=>node.props?.accessibilityLabel==='Score Hole 10').props.onPress();
 render(pairCard);
 assert.deepEqual(scoreRequest,{card:pairCard,courseName:layout.label,hole:10,holeCount:18});

 const start = startCard => {
  const nodes = render(startCard);
  const back = nodes.find(node=>node.type==='Pressable'&&hasText(all(node),'Back to hole map'));
  if(back)back.props.onPress();
  const listBack = render(startCard).find(node=>node.type==='Pressable'&&hasText(all(node),'Back to mapped holes'));
  if(listBack)listBack.props.onPress();
  render(startCard).find(node=>node.type==='Pressable'&&hasText(all(node),'Start Round')).props.onPress();
  render(startCard);
  return scoreRequest;
 };
 assert.deepEqual(start(undefined),{card:standalone[1],courseName:layout.label,holeCount:9,mapCourseId:'golfbert-preview-201'});
 const slice=start(pairCard);
 assert.equal(slice.holeCount,9);
 assert.equal(slice.mapCourseId,'golfbert-preview-201');
 assert.notEqual(slice.card.courseId,pairCard.courseId);
 assert.deepEqual(slice.card.holes.map(row=>[row.number,row.yards]),Array.from({length:9},(_,i)=>[i+1,459+i]));
});

test('Great Gorge search shows one club while opening the original ordered layout records',()=>{
 const {groupCourseSearchResults}=source().load('soulgolf/memberCourses/courseSearchGroups.ts');
 const club={key:'club',name:'Great Gorge',city:'Vernon',state:'NJ',zip:'07462'};
 const pair=(key,names)=>({key,name:'Great Gorge Golf Club '+names+' Course',city:'McAfee',state:'New Jersey',zip:'07428',discoveryCountryCode:'US'});
 const railLake=pair('rail-lake','Rail Lake'),quarryRail=pair('quarry-rail','Quarry Rail'),lakeQuarry=pair('lake-quarry','Lake Quarry');
 const unrelated={...railLake,key:'other',city:'Other Town',state:'PA',zip:'18428'};
 const rows=groupCourseSearchResults([club,railLake,quarryRail,lakeQuarry,unrelated]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].course,club);
 assert.deepEqual(rows[0].group.layouts.map(layout=>[layout.names.join('/'),layout.course.key]),[
  ['Rail/Lake','rail-lake'],['Quarry/Rail','quarry-rail'],['Lake/Quarry','lake-quarry'],
 ]);
 assert.equal(rows[0].group.layouts[0].course,railLake);
 assert.equal(rows[1].course,unrelated);
});

test('round holes on an ordered pair use the corresponding mapped nine and local hole number',()=>{
 const {pairMapForHole}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const maps=[{id:13,label:'Rail',teeOffset:0},{id:21,label:'Lake',teeOffset:9}];
 assert.deepEqual(pairMapForHole(maps,1),{...maps[0],hole:1});
 assert.deepEqual(pairMapForHole(maps,9),{...maps[0],hole:9});
 assert.deepEqual(pairMapForHole(maps,10),{...maps[1],hole:1});
 assert.deepEqual(pairMapForHole(maps,18),{...maps[1],hole:9});
 assert.equal(pairMapForHole(maps,19),undefined);
});

test('a regulation-length Golfbert card with defaulted pars is withheld without hiding normal par-three cards',()=>{
 const {isConsistentGolfbertTee}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const card=yards=>({holes:yards.map((yards,index)=>({number:index+1,yards,par:3}))});
 assert.equal(isConsistentGolfbertTee(card([190,513,219,349,397,171,450,448,394])),false);
 assert.equal(isConsistentGolfbertTee(card([173,475,181,317,369,137,398,424,312])),false);
 assert.equal(isConsistentGolfbertTee(card([134,151,145,174,192,201,122,154,164])),true);
});

test('Fiddler’s Elbow shows the three named layouts without opening a mixed facility hole list',()=>{
 const {courseLayoutName,groupCourseSearchResults}=source().load('soulgolf/memberCourses/courseSearchGroups.ts');
 const club={key:'club',name:"Fiddler's Elbow Country Club",city:'Bedminster',state:''};
 const layout=(name,city,zip)=>({key:name,name:name+' Course At Fiddlers Elbow Country Club',city,state:'NJ',zip});
 const forest=layout('Forest','Bedminster','07921'),meadow=layout('Meadow','Bedminster','07921');
 const river=layout('River','Bedminster Township',undefined);
 const rows=groupCourseSearchResults([club,forest,meadow,river]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].group.name,club.name);
 assert.equal(rows[0].group.overview,undefined);
 assert.equal(rows[0].course,club);
 assert.deepEqual(rows[0].group.layouts.map(item=>item.names[0]),['Forest','Meadow','River']);
 assert.equal(rows[0].group.layouts[2].course,river);
 assert.deepEqual(courseLayoutName(forest.name),{
  facility:'Fiddlers Elbow Country Club',
  names:['Forest'],
 });
});

test('named scorecard lookup matches an exact layout across directory and provider naming formats',async()=>{
 const {createGolfCourseScorecardLookup}=await import('../../supabase/functions/_shared/golfcourseapi-scorecard.mjs');
 const clubName="Fiddler's Elbow Country Club";
 const location={city:'Bedminster Township',state:'NJ',country:'United States'};
 const forest={id:'ab123456',club_name:clubName,course_name:'Forest Course',location};
 const river={...forest,id:'ab123457',course_name:'River Course At Fiddlers Elbow Country Club'};
 const requested=[];
 const lookup=createGolfCourseScorecardLookup({apiKey:'test',fetcher:async url=>{
  const path=new URL(url).pathname;
  if (path==='/v1/search') return Response.json({courses:[forest,river]});
  const record=[forest,river].find(row=>path.endsWith('/'+row.id));
  assert.ok(record);
  requested.push(record.id);
  const holes=Array.from({length:18},()=>({par:4,yardage:380,handicap:5}));
  return Response.json({course:{...record,tees:{male:[{tee_name:'White',number_of_holes:18,holes}]}}});
 }});
 const input={clubName,city:'Bedminster',region:'NJ',country:'US'};
 assert.equal((await lookup({...input,layout:'Forest'})).id,forest.id);
 assert.equal((await lookup({...input,layout:'Forest/Course'})).id,forest.id);
 assert.equal((await lookup({...input,layout:'River'})).id,river.id);
 assert.equal(await lookup({...input,layout:'Meadow'}),null);
 assert.equal(await lookup({...input,layout:'Forest',city:'Other City'}),null);
 assert.deepEqual(requested,[forest.id,forest.id,river.id]);
});

test('Fiddler’s Elbow thumbnail lookup keeps the provider River layout distinct from Forest',()=>{
 const {golfbertNamedLayout,golfbertFacilityLayouts}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const river=golfbertNamedLayout('River Course At Fiddlers Elbow Country Club');
 const {facility,name}=river;
 const rows=['River Course','Forest Course'].map((label,index)=>({
  id:index+1,label:`Fiddler's Elbow C.C. (${label})`,city:'Bedminster Township',state:'NJ',zip:'07921',
 }));
 const nearby=golfbertFacilityLayouts({name:facility,city:'Bedminster',state:'NJ',zip:'07921'},[
  ...rows,{...rows[0],id:3,zip:'99999'},
 ]);
 assert.deepEqual(nearby.filter(row=>golfbertNamedLayout(row.label)?.name===name).map(row=>row.id),[1]);
});

test('detects multiple formats for Myrtlewood and Bethpage while keeping distant clubs separate',()=>{
 const {groupCourseSearchResults}=source().load('soulgolf/memberCourses/courseSearchGroups.ts');
 const pine={key:'pine',name:'PineHills At Myrtlewood Golf Club',city:'Myrtle Beach',state:'SC'};
 const palmetto={...pine,key:'palmetto',name:'Myrtlewood Golf Club (Palmetto)'};
 const unrelated={...palmetto,key:'other',city:'Greenville',zip:'29601'};
 const bethpage={key:'bethpage-black',name:'Bethpage State Park - Black Course',city:'Farmingdale',state:'NY'};
 const red={...bethpage,key:'bethpage-red',name:'Bethpage State Park - Red Course'};
 const rows=groupCourseSearchResults([pine,palmetto,unrelated,bethpage,red]);
 assert.deepEqual(rows.map(row=>row.group?.name??row.course.key),['Myrtlewood Golf Club','other','Bethpage State Park']);
 assert.equal(rows[0].group.layouts[1].course,palmetto);
 assert.equal(rows[2].group.layouts[1].course,red);
});

test('Golfbert map references draw a line and show hazard distances only when consistent with the tee card',()=>{
 const src=programVisualSource(390,844,undefined,{initialStates:{ScorecardHoleAerial:{0:true}}});
 const {ScorecardHoleAerial}=src.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const tee={latitude:41.2,longitude:-74.5};
 const green={latitude:41.203,longitude:-74.5};
 const points=[{latitude:41.202,longitude:-74.5},
  {latitude:41.2021,longitude:-74.5001},{latitude:41.2021,longitude:-74.4999}];
 const render=(yards)=>src.expand({type:ScorecardHoleAerial,props:{
  courseId:'golfbert-preview-123',hole:1,courseName:'Test Course',par:4,yards,teeName:'Gold',
  mapOnly:true,
  paidPreview:{data:{tee,teeName:'Gold',green,polygons:[{key:'Sand0',points,fill:'#ddaa88'},{key:'Water1',points,fill:'#446688'}]}},
 }});
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const nodes=all(render(360));
 assert.ok(nodes.some(node=>node.type==='Text'&&node.props.children.includes('Map est. · yd')));
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel?.startsWith('Bunker near edge ')));
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel?.startsWith('Water near edge ')));
 assert.ok(nodes.some(node=>node.type==='NativeGooglePolyline'&&node.props.strokeColor==='#FFFDF4'));
 const conflicting=all(render(175));
 assert.ok(!conflicting.some(node=>node.type==='NativeGooglePolyline'&&node.props.strokeColor==='#FFFDF4'));
 assert.ok(!conflicting.some(node=>node.props?.accessibilityLabel?.startsWith('Bunker near edge ')));
 assert.ok(conflicting.some(node=>node.type==='Text'&&node.props.children.includes('Tee position is unavailable · Golfbert')));
});

test('a static hole diagram retains map yardage when the native and interactive maps are unavailable',()=>{
 const src=programVisualSource(960,600);
 const {ScorecardHoleAerial}=src.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const tee={latitude:41.2,longitude:-74.5},green={latitude:41.203,longitude:-74.5};
 const holeLayout={kind:'fairwaymapper-osm',sourceHash:'mapped-layout',sourceURL:'https://api.fairwaymapper.com/api/interpreter',
  holeNumbers:[1],paths:new Map([[1,[tee,green]]])};
 const tree=src.expand({type:ScorecardHoleAerial,props:{
  courseId:'fixture',hole:1,courseName:'Fixture',par:4,yards:360,teeName:'White',holeLayout,holeActions:[],
 }});
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const nodes=all(tree);
 assert.ok(nodes.some(node=>node.props?.testID==='fairwaymapper-hole-thumbnail-1'));
 const panel=nodes.find(node=>node.props?.testID==='hole-distance-panel');
 assert.ok(all(panel).some(node=>/^Green ref\. \d+ yards, estimated map distance$/.test(node.props?.accessibilityLabel??'')));
});

test('a bound OSM hole without a tee card opens a usable yardage line',()=>{
 const src=programVisualSource(390,844,undefined,{initialStates:{SatelliteCourseScreen:{0:{ready:true,reason:''}}}});
 const {SatelliteCourseScreen}=src.load('soulgolf/satellite/SatelliteCourseScreen.tsx');
 const tee={latitude:41.2,longitude:-74.5},turn={latitude:41.201,longitude:-74.4995},green={latitude:41.203,longitude:-74.5};
 const layout={kind:'fairwaymapper-osm',directoryKey:'mapped-nine',holeNumbers:[1],paths:new Map([[1,[tee,turn,green]]])};
 const render=()=>src.expand({type:SatelliteCourseScreen,props:{
  course:{key:'mapped-nine',name:'Mapped Nine'},layout,map:null,onBack(){},targetMemberScope:'member',
  targetReadFix:()=>Promise.reject(Error('GPS is opt-in')),
 }});
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const nodes=all(render());
 const panel=nodes.find(node=>node.props?.testID==='hole-distance-panel');
 assert.ok(all(panel).some(node=>node.props?.accessibilityLabel?.startsWith('Green ref. ')));
 const lines=nodes.filter(node=>node.type==='NativeGooglePolyline'&&node.props.strokeColor==='#FFFDF4');
 assert.deepEqual(lines.map(line=>line.props.coordinates),[[tee,turn],[turn,green]]);
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Use live GPS for mapped hole'));
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition'&&node.props.draggable));
});

test('an unusable map tee leaves the green up and preserves target-to-green yardage',()=>{
 const src=programVisualSource(390,844,undefined,{initialStates:{ScorecardHoleAerial:{0:true}}});
 const {ScorecardHoleAerial}=src.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const green={latitude:33.74,longitude:-78.88};
 const northFairway={latitude:33.742,longitude:-78.88};
 const wrongTee={latitude:33.74,longitude:-78.87};
 const data={tee:wrongTee,green,polygons:[{key:'Fairway0',fill:'#559955',points:[
  northFairway,{latitude:33.7418,longitude:-78.8801},{latitude:33.7403,longitude:-78.8801},
 ]}]};
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const nodes=all(src.expand({type:ScorecardHoleAerial,props:{
  courseId:'golfbert-preview-123',hole:1,par:4,yards:341,teeName:'Gold',mapOnly:true,
  holeActions:[],readFix:()=>Promise.reject(Error('GPS is opt-in')),paidPreview:{data},
 }}));
 const map=nodes.find(node=>node.type==='NativeGoogleMap');
 assert.ok(Math.abs(map.props.initialCamera.heading-180)<1);
 const target=nodes.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition');
 assert.equal(target.props.draggable,true);
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Enable live GPS'));
 const lines=nodes.filter(node=>node.type==='NativeGooglePolyline'&&node.props.strokeColor==='#FFFDF4');
 assert.ok(lines.some(line=>line.props.coordinates[0].latitude===target.props.coordinate.latitude&&
  line.props.coordinates[1]===green));
 assert.ok(lines.every(line=>!line.props.coordinates.includes(wrongTee)));
 assert.equal(nodes.filter(node=>/^Approximately [0-9]+ yards$/.test(node.props?.accessibilityLabel??'')).length,1);
});

test('a fallback hole uses the draggable tracker and switches its origin to nearby GPS',()=>{
 const tee={latitude:41.2,longitude:-74.5};
 const turn={latitude:41.2013,longitude:-74.4995};
 const green={latitude:41.203,longitude:-74.5};
 const moved={latitude:41.2016,longitude:-74.4991};
 const fix={latitude:41.2006,longitude:-74.4999};
 const src=programVisualSource(390,844,file=>file==='soulgolf/satellite/useHoleGPS.ts'
  ? `import {useState} from 'react';
    export function useHoleGPS(_map,_deadline,readFix,enabled){
      const [live,setLive]=useState(false);
      return {live,setLive,fix:enabled&&live&&readFix?readFix():null};
    }`
  : fs.readFileSync(file,'utf8'),{initialStates:{ScorecardHoleAerial:{0:true}}});
 const {ScorecardHoleAerial}=src.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const render=()=>all(src.expand({type:ScorecardHoleAerial,props:{
  courseId:'mapped-course',hole:2,courseName:'Test Course',par:4,yards:360,teeName:'Blue',mapOnly:true,
  holeActions:[],readFix:()=>fix,
  holeLayout:{paths:new Map([[2,[tee,turn,green]]])},
  paidPreview:{data:{tee:{latitude:41.19,longitude:-74.5},green,polygons:[]}},
 }}));
 const marker=nodes=>nodes.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition');
 const lines=nodes=>nodes.filter(node=>node.type==='NativeGooglePolyline'&&node.props.strokeColor==='#FFFDF4');
 let nodes=render();
 assert.equal(marker(nodes).props.draggable,true);
 assert.deepEqual(marker(nodes).props.coordinate,turn);
 assert.deepEqual(lines(nodes).map(line=>line.props.coordinates),[[tee,turn],[turn,green]]);
 marker(nodes).props.onDragEnd({nativeEvent:{coordinate:moved}});
 nodes=render();
 assert.deepEqual(lines(nodes).map(line=>line.props.coordinates),[[tee,moved],[moved,green]]);
 assert.equal(nodes.filter(node=>node.props?.accessibilityLabel==='Your GPS position').length,0);
 nodes.find(node=>node.props?.accessibilityLabel==='Enable live GPS').props.onPress();
 nodes=render();
 assert.deepEqual(nodes.find(node=>node.props?.accessibilityLabel==='Your GPS position').props.coordinate,fix);
 assert.deepEqual(lines(nodes).map(line=>line.props.coordinates),[[fix,moved],[moved,green]]);
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Center on my location'));
});

test('a matching Golfbert preview opens from the regular hole list with its GolfCourseAPI tee facts',()=>{
 const course={key:'course:pinehills',name:'Pinehills At Myrtlewood Golf Club',city:'Myrtle Beach',state:'SC',zip:'29577'};
 const card={courseId:'course-api-pinehills',courseName:course.name,teeName:'White',holes:[
  {number:1,yards:358,par:4,strokeIndex:9},
 ]};
 const matchingMap={id:123,label:'Myrtlewood Golf Club (Pinehills)'};
 const tee={latitude:33.74,longitude:-78.88};
 const green={latitude:33.742,longitude:-78.88};
 const points=[green,{latitude:33.7421,longitude:-78.8801},{latitude:33.7421,longitude:-78.8799}];
 const preview={tee,green,polygons:[{key:'Green0',points,fill:'#66aa44'}]};
 const entry={key:course.key,member:'member'};
 const src=programVisualSource(390,844,undefined,{initialStates:{CourseExperience:{
  8:{...entry,card},11:{...entry,map:matchingMap},13:{...entry,data:{'123:1':{preview,teeSpecific:false}}},
 }}});
 const {CourseExperience}=src.load('soulgolf/satellite/CourseExperience.tsx');
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const render=()=>all(src.expand({type:CourseExperience,props:{
  course,map:null,targetMemberScope:'member',currentMember:()=> 'member',memberSessionCurrent:()=>true,onBack(){},
 }}));
 const rows=render();
 assert.ok(rows.some(node=>node.props?.accessibilityLabel==='Hole 1 map thumbnail · Golfbert'));
 rows.find(node=>node.props?.testID==='hole-row-1').props.onPress();
 const detail=render().filter(node=>node.type==='Text').map(node=>node.props.children.join('')).join(' ');
 assert.match(detail,/White tee · 358 yd from tee · Par 4 · Hcp 9/);
});

test('normal hole rows prefer the selected Golfbert layout’s thumbnails when a facility has no unique direct record',()=>{
 const course={key:'club',name:'Example Golf Club',city:'Monroe',state:'NY',zip:'10950'};
 const scope={key:course.key,member:'member'};
 const card={courseId:'golfbert-preview-123',courseName:'Example Golf Club · Second layout',teeName:'White',
  holes:[{number:1,yards:350,par:4},{number:2,yards:150,par:3}]};
 const tee={latitude:41.2,longitude:-74.5},green={latitude:41.203,longitude:-74.5};
 const preview={tee,green,polygons:[{key:'Green0',points:[green,
  {latitude:41.2031,longitude:-74.5001},{latitude:41.2031,longitude:-74.4999}],fill:'#66aa44'}]};
 const src=programVisualSource(390,844,undefined,{initialStates:{CourseExperience:{
  7:{...scope,card},13:{...scope,data:{'123:1':{preview,teeSpecific:true},'456:2':{preview,teeSpecific:false}}},
 }}});
 const {CourseExperience}=src.load('soulgolf/satellite/CourseExperience.tsx');
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const nodes=all(src.expand({type:CourseExperience,props:{
  course,map:null,targetMemberScope:'member',currentMember:()=> 'member',memberSessionCurrent:()=>true,onBack(){},
 }}));
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 1 map thumbnail · Golfbert'));
 assert.ok(!nodes.some(node=>node.props?.accessibilityLabel==='Hole 2 map thumbnail · Golfbert'));
});

test('a mapped manual round opens the hole map with GPS and can switch to scoring without a tee card',()=>{
 const src=programVisualSource(390,844,undefined,{initialStates:{
  PhoneFieldScoring:{
   1:{id:'phone:1795190000000:manual1',courseId:'directory:example',courseName:'Example',
    teeId:'not-selected',teeName:'Tee unverified',holesToPlay:9,sync:'offline',
    holes:Array.from({length:18},(_,index)=>({number:index+1,par:null,strokes:null,putts:null}))},
   7:true,21:{current:true},
  },
 }});
 const {CourseBookingDiscovery}=src.load('soulgolf/canonical/src/data/teeTimes/discovery.ts');
 const fixture=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(c=>c.booking.key==='otterkill');
 const layout={...src.load('soulgolf/fairwaymapper/layout.ts').fairwayMapperLayout(fixture,true),directoryKey:'directory:example'};
 const {PhoneFieldScoring}=src.load('soulgolf/PhoneFieldScoring.tsx');
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const render=(localHoleLayout=layout)=>all(src.expand({type:PhoneFieldScoring,props:{
  manualOnly:true,localHoleLayout,initialManualCourseName:'Example',
  readFix:()=>Promise.reject(Error('GPS is opt-in')),memberId:'member',currentMember:()=> 'member',
  memberSessionCurrent:()=>true,onExit:()=>{},
 }}));
 let nodes=render();
 nodes.find(node=>node.props?.onLayout).props.onLayout({nativeEvent:{layout:{width:235,height:410}}});
 nodes=render();
 assert.ok(nodes.some(node=>node.props?.testID==='premium-geographic-hole'));
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Enable live GPS'));
 nodes.find(node=>node.props?.accessibilityLabel==='Score').props.onPress();
 nodes=render();
 assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Strokes'));
 assert.ok(nodes.some(node=>node.props?.children?.includes('‹ Map · Hole 1')));
 const otherLayout=render({...layout,directoryKey:'directory:other'});
 assert.ok(otherLayout.some(node=>node.props?.accessibilityLabel==='Strokes'));
 assert.ok(!otherLayout.some(node=>node.props?.children?.includes('‹ Map · Hole 1')));
});

test('satellite hole preview puts scoring and hole navigation in the map row',()=>{
 const src=programVisualSource();
 const {SatelliteCourseScreen}=src.load('soulgolf/satellite/SatelliteCourseScreen.tsx');
 const course={key:'directory:example',name:'Example Course',city:'Example',state:'NY'};
 const selected=[];
 const first={latitude:41.2,longitude:-74.4},last={latitude:41.203,longitude:-74.401};
 const props={course,map:null,layout:{directoryKey:course.key,holeNumbers:[1,2],
  paths:new Map([[1,[first,last]],[2,[last,first]]])},onBack(){},onManualScoring:hole=>selected.push(hole)};
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'
  ?[node,...all(node.props?.children)]:[];
 const render=()=>all(src.expand({type:SatelliteCourseScreen,props}));
 const controls=nodes=>all(nodes.find(node=>node.props?.testID==='hole-map-row'))
  .find(node=>node.props?.testID==='hole-map-actions');
 let nodes=render();
 const manual=all(controls(nodes)).find(node=>node.props?.accessibilityLabel==='Manual Scoring');
 assert.equal(nodes.filter(node=>node.props?.accessibilityLabel==='Manual Scoring').length,1);
 manual.props.onPress();
 assert.deepEqual(selected,[1]);
 all(controls(nodes)).find(node=>node.props?.accessibilityLabel==='Next hole').props.onPress();
 nodes=render();
 assert.equal(all(controls(nodes)).find(node=>node.props?.accessibilityLabel==='Next hole').props.disabled,true);
 all(controls(nodes)).find(node=>node.props?.accessibilityLabel==='Manual Scoring').props.onPress();
 assert.deepEqual(selected,[1,2]);
});

test('an unscored hole uses a plausible reference beyond a short fairway patch to frame the green above the tee end',()=>{
 const {golfbertFramingStart}=source().load('soulgolf/satellite/golfbertPreview.ts');
 const green={latitude:41.2,longitude:-74.5};
 const tee={latitude:41.2017,longitude:-74.5};
 const fairwayEnd={latitude:41.2007,longitude:-74.5};
 const polygons=[{key:'Fairway0',points:[fairwayEnd,{latitude:41.2003,longitude:-74.5001}]}];
 assert.equal(golfbertFramingStart({tee,green,polygons},0),tee);
 // A vector across the green from the playing corridor must not flip the image.
 assert.equal(golfbertFramingStart({tee:{...tee,latitude:41.1983},green,polygons},0),fairwayEnd);
 assert.equal(golfbertFramingStart({tee,green,polygons:[]},0),tee);
});


test('a located scorecard can bind a same-name mapped course without attaching a mixed facility to a named layout',()=>{
 const {directoryOsmRefForLocation}=source().load('soulgolf/fairwaymapper/directory.ts');
 const patriot={name:'Patriot Hills Golf Club',city:'Stony Point',state:'NY',postalCode:'10980'};
 const newYork={latitude:41.22464,longitude:-74.03099};
 assert.deepEqual(directoryOsmRefForLocation(patriot,newYork),{type:'way',id:135578549});
 assert.equal(directoryOsmRefForLocation(patriot,{latitude:36.12,longitude:-83.49}),undefined);
 const fiddlers={name:'River Course At Fiddlers Elbow Country Club',city:'Bedminster',state:'NJ',postalCode:'07921'};
 assert.equal(directoryOsmRefForLocation(fiddlers,{latitude:40.64117,longitude:-74.73222}),undefined);
});

test('the GolfCourseAPI scorecard forwards verified course coordinates but rejects invalid or mismatched records',async()=>{
 const {createGolfCourseScorecardLookup}=await import('../../supabase/functions/_shared/golfcourseapi-scorecard.mjs');
 const input={clubName:'Example Golf Club',layout:'Example Golf Club',city:'Stony Point',region:'NY',country:'US'};
 const course={id:'ab123456',club_name:input.clubName,course_name:input.layout,
  location:{city:input.city,state:input.region,country:'United States',latitude:41.22464,longitude:-74.03099},
  tees:{male:[{tee_name:'White',number_of_holes:18,holes:Array.from({length:18},()=>({par:4,yardage:350}))}]},
 };
 const lookup=createGolfCourseScorecardLookup({apiKey:'test',fetcher:async url=>new URL(url).pathname==='/v1/search'
  ?Response.json({courses:[course]}):Response.json({course})});
 assert.deepEqual((await lookup(input)).location,{latitude:41.22464,longitude:-74.03099});
 course.location.latitude=220;
 assert.equal((await lookup(input)).location,undefined);
 assert.equal(await lookup({...input,region:'TN'}),null);
});


test('course lists report every visible hole on a tablet for thumbnail loading',()=>{
 const preview=programVisualSource(800,1280);
 const {CourseHoleList}=preview.load('soulgolf/satellite/CourseHoleList.tsx');
 const course={key:'mapped-course',name:'Mapped Course',city:'Hamburg',state:'NJ',course:{id:'mapped-course',name:'Mapped Course',holes:[],tees:[]}};
 const holeNumbers=Array.from({length:9},(_,index)=>index+1);
 let reported;
 const tree=preview.expand({type:CourseHoleList,props:{
  course,map:null,layout:null,onBack(){},onHole(){},onOverview(){},
  localTee:{holes:holeNumbers.map(number=>({number,par:4,yards:380}))},
  onVisibleHoles:numbers=>{reported=numbers;},
 }});
 const list=node=>Array.isArray(node)?node.map(list).find(Boolean):node?.type==='FlatList'?node:list(node?.props?.children??[]);
 list(tree).props.onViewableItemsChanged({viewableItems:holeNumbers.map(item=>({item}))});
 assert.deepEqual(reported,holeNumbers);
});


test('a facility with duplicate hole numbers offers layout selection without inventing maps',()=>{
 const s=source(),{fairwayMapperMemberGeometryLayout}=s.load('soulgolf/fairwaymapper/layout.ts');
 const {CourseHoleList}=s.load('soulgolf/satellite/CourseHoleList.tsx');
 const course={key:'facility-map',name:'Mapped Facility',city:'Bedminster',state:'NJ',course:{id:'facility-map',name:'Mapped Facility',city:'Bedminster',state:'NJ',holes:[],tees:[]}};
 const lines=[1,2,3,1,2,3,4].map((hole,index)=>({
  type:'Feature',geometry:{type:'LineString',coordinates:[[-74.7+index*.001,40.6],[-74.7+index*.001,40.601]]},
  properties:{kind:'hole',hole,source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'},
 }));
 const layout=fairwayMapperMemberGeometryLayout(course,{
  courseId:course.course.id,sourceSHA256:'a'.repeat(64),attribution:'OpenStreetMap',
  expiresAt:Date.now()+60000,fetchedAt:Date.now(),features:lines,
 });
 assert.deepEqual(layout.ambiguousHoleNumbers,[1,2,3]);
 assert.deepEqual([...layout.paths.keys()],[4]);
 let returned=0;
 const all=n=>Array.isArray(n)?n.flatMap(all):n&&typeof n==='object'?[n,...all(n.props?.children)]:[];
 const nodes=all(s.expand({type:CourseHoleList,props:{course,map:null,layout,onBack:()=>returned++,onHole(){},onOverview(){}}}));
 for(const hole of [1,2,3]){
  const row=nodes.find(n=>n.props?.testID==='hole-row-'+hole);
  assert.equal(row.props.accessibilityLabel,'Choose a course layout for Hole '+hole);
  row.props.onPress();
 }
 assert.equal(returned,3);
 assert.equal(nodes.find(n=>n.props?.testID==='hole-row-4').props.accessibilityLabel,'Open Hole 4');
});


test('map-reference yardages include nearby mapped hazard edges and exclude off-hole context',()=>{
 const {nearbyMappedHazards,mapReferenceDistanceRows}=source().load('soulgolf/satellite/mapReferenceDistances.ts');
 const point=(latitude,longitude)=>({latitude,longitude});
 const rectangle=(south,west,north,east)=>[
  point(south,west),point(south,east),point(north,east),point(north,west),point(south,west),
 ];
 const tee=point(41.2,-74.5),green=point(41.203,-74.5);
 const outline=rectangle(41.1998,-74.5004,41.2032,-74.4996);
 const layout={
  kind:'fairwaymapper-osm',sourceURL:'https://api.fairwaymapper.com/api/interpreter',sourceHash:'verified',
  paths:new Map([[1,[tee,green]]]),expiresAt:200,
  context:new Map([[1,[
   {key:'near',kind:'bunker',rings:[rectangle(41.2027,-74.5001,41.2029,-74.5)]},
   {key:'outside',kind:'water_hazard',rings:[rectangle(41.201,-74.51,41.202,-74.509)]},
  ]]]),
 };
 const hazards=nearbyMappedHazards(layout,1,outline,100);
 const rows=mapReferenceDistanceRows(tee,green,hazards);
 assert.deepEqual(rows.map(row=>row.label),['Green ref.','Bunker near edge']);
 assert.ok(rows[0].yards>rows[1].yards);
 assert.deepEqual(nearbyMappedHazards(layout,1,outline,200),[]);
 assert.deepEqual(mapReferenceDistanceRows(undefined,green,hazards),[]);
});
