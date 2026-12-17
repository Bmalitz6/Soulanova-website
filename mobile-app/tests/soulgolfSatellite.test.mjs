import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import ts from 'typescript';import {createRequire} from 'node:module';
import {programVisualSource} from './support/programVisualSource.mjs';
const require=createRequire(import.meta.url);
function load(file){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(require,m,m.exports);return m.exports;}
const {fitSatelliteCamera,discoveryCamera,satelliteHole}=load('soulgolf/satellite/model.ts'),{hasSatelliteMapView,satelliteAvailability}=load('soulgolf/satellite/availability.ts');
test('satellite view recognizes the Fabric Google map on each mobile platform',()=>{
 const registered=new Set(['RNMapsMapView','RNMapsGoogleMapView']);
 assert.equal(hasSatelliteMapView('android',name=>registered.has(name)),true);
 assert.equal(hasSatelliteMapView('ios',name=>registered.has(name)),true);
 assert.equal(hasSatelliteMapView('android',name=>name==='AIRMap'),true);
 assert.equal(hasSatelliteMapView('ios',name=>name==='AIRGoogleMap'),true);
 assert.equal(hasSatelliteMapView('ios',name=>name==='RNMapsMapView'),false);
 assert.equal(hasSatelliteMapView('android',()=>false),false);
});
const now=100000;
// Internal, original, non-course-specific schema coordinates. Never shipped as an owner demo.
const dto=()=>({sourceClass:'STRACKA_INTERNAL',source:{displayUntil:now+1000},coordinateReview:{fieldOrder:'named-latitude-longitude',crs:'EPSG:4326',evidenceRef:'LOCAL-REVIEW',bounds:{west:1,east:2,south:1,north:2}},review:{state:'outline-development-reviewed',licenseEvidenceRef:'LOCAL-LICENSE',selectionEvidenceRef:'LOCAL-HOLE'},outlines:[{sourceItemIndex:0,sourceShapeIndex:0,sourceType:'GreenTrace',points:[{latitude:1.2,longitude:1.2},{latitude:1.3,longitude:1.3}]}]});
test('satellite fit uses unmodified coordinates, finite bounds, north-up and conservative limits',()=>{const points=dto().outlines[0].points,before=JSON.stringify(points),camera=fitSatelliteCamera(points,390,500);assert.equal(camera.heading,0);assert.equal(camera.pitch,0);assert.ok(camera.zoom>3&&camera.zoom<20);assert.ok(camera.center.longitude>1.2&&camera.center.longitude<1.3);assert.equal(JSON.stringify(points),before);for(const p of [[{latitude:NaN,longitude:1}],[{latitude:90,longitude:1}],[{latitude:1,longitude:1},{latitude:1,longitude:150}]])assert.equal(fitSatelliteCamera(p,390,500),null);});
test('course-level camera requires a provider location; no fallback guesses or fictional satellite course',()=>{const c={course:{demo:false,location:{latitude:1,longitude:2},locationSource:'LOCAL fixture provider'}};assert.equal(discoveryCamera(c,390,500).zoom,15);assert.equal(discoveryCamera({course:{...c.course,demo:true}},390,500),null);assert.equal(discoveryCamera({course:{...c.course,locationSource:undefined}},390,500),null);assert.equal(discoveryCamera({},390,500),null);});
test('overlay eligibility rejects unconfirmed CRS, expired, synthetic, unreviewed and out-of-bounds source',()=>{for(const change of [d=>d.coordinateReview.crs='provider-geographic-unconfirmed',d=>d.source.displayUntil=now,d=>d.sourceClass='SCHEMA_FIXTURE',d=>d.review.licenseEvidenceRef=null,d=>d.outlines[0].points[0].latitude=4]){const d=dto();change(d);assert.equal(satelliteHole(d,now,390,500).camera,null);}const d=dto(),before=JSON.stringify(d),result=satelliteHole(d,now,390,500);assert.ok(result.camera);assert.deepEqual(result.chains[0].points,d.outlines[0].points);assert.equal(JSON.stringify(d),before);assert.ok(!JSON.stringify(result).includes('par'));});
test('old installed client fails safely; configured native iOS/Android selected explicitly, no browser fallback',async()=>{assert.equal((await satelliteAvailability('ios',undefined,false,false)).ready,false);assert.equal((await satelliteAvailability('ios',undefined,true,false)).ready,false);let calls=0;assert.equal((await satelliteAvailability('ios',{satelliteConfiguration:async()=>{calls++;return{configured:true,legalNotices:'LOCAL notices'};}},true,false)).ready,true);assert.equal(calls,1);assert.equal((await satelliteAvailability('android',undefined,true,false)).ready,false);assert.equal((await satelliteAvailability('android',undefined,true,true)).ready,true);assert.equal((await satelliteAvailability('web',undefined,true,true)).ready,false);});
test('native map uses Google satellite, no user GPS, no custom tile/imagery/export services; attribution is not covered by HUD',()=>{const s=(fs.readFileSync('soulgolf/satellite/SatelliteCourseScreen.tsx','utf8')+fs.readFileSync('soulgolf/satellite/NativeSatelliteSurface.tsx','utf8'));assert.match(s,/provider=\{sdk.PROVIDER_GOOGLE\} mapType="satellite"/);assert.match(s,/showsUserLocation=\{false\}/);assert.match(s,/<Polyline/);assert.doesNotMatch(s,/<Polygon|UrlTile|LocalTile|takeSnapshot|cacheEnabled|watchPosition|\/maps\/api\//);assert.match(s,/legalNotices/);assert.match(s,/hole.reason/);});
test('Google config preserves existing plugin/extra settings, never commits keys and uses two SDK restrictions',()=>{const {readMapsSettings}=require('../config/googleMaps.cjs'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'soulgolf-maps-config-'));try{assert.deepEqual(readMapsSettings(tmp,{}),{ios:'',android:''});fs.writeFileSync(path.join(tmp,'.env.google-maps.local'),'GOOGLE_MAPS_IOS_API_KEY=invalid\n',{mode:0o600});assert.throws(()=>readMapsSettings(tmp,{}),/format/);fs.chmodSync(path.join(tmp,'.env.google-maps.local'),0o644);assert.throws(()=>readMapsSettings(tmp,{}),/0600/);const config=require('../app.config.js')({config:{plugins:['existing'],extra:{kept:true},ios:{bundleIdentifier:'existing'}}});assert.equal(config.plugins[0],'existing');assert.equal(config.extra.kept,true);assert.equal(config.ios.bundleIdentifier,'existing');assert.equal(config.android.package,'com.soulanova.wellness');}finally{fs.rmSync(tmp,{recursive:true});}});
test('customer course maps do not dispatch provider requests; retired illustrated path is not normal member UI',()=>{const screen=fs.readFileSync('soulgolf/memberCourses/MemberCoursesScreen.tsx','utf8'),explore=fs.readFileSync('soulgolf/DeliveredCourseExplorer.tsx','utf8'),host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');assert.match(screen,/CourseSelectionView/);assert.match(screen,/actions=\{flow\}/);assert.match(fs.readFileSync('soulgolf/memberCourses/CourseSelectionView.tsx','utf8'),/flow.preview\(course\)/);assert.doesNotMatch(screen,/flow.open\(course\)|SoulGolfCourseMap/);assert.match(explore,/if\(memberSearch\)return memberSearch/);assert.match(host,/provider:teeDiscovery/);});

test('verified course imagery remains available with no hole response in either requested mode, without claiming Hole1',()=>{for(const ready of [false,true])for(const mode of ['hole','overview']){const source=programVisualSource(390,844,undefined,{initialStates:{SatelliteCourseScreen:{0:{ready,reason:'LOCAL missing native SDK'},1:false,2:0,3:mode}}}),component=source.load('soulgolf/satellite/SatelliteCourseScreen.tsx').SatelliteCourseScreen,course={key:'LOCAL',name:'LOCAL',course:{demo:false,locationSource:'unit input',location:{latitude:1.2,longitude:1.2}}},tree=source.expand({type:component,props:{course,map:null,onBack(){}}}),all=n=>Array.isArray(n)?n.flatMap(all):!n||typeof n!=='object'?[]:[n,...all(n.props?.children)],nodes=all(tree),maps=nodes.filter(n=>n.type==='NativeGoogleMap');assert.equal(maps.length,ready?1:0);if(maps.length){assert.equal(maps[0].props.mapType,'satellite');assert.deepEqual(maps[0].props.children.filter(Boolean),[]);}assert.ok(nodes.some(n=>n.type==='Text'&&[n.props.children].flat(Infinity).join('')==='Course overview'));assert.ok(!nodes.some(n=>n.type==='Text'&&[n.props.children].flat(Infinity).join('')==='Hole 01'));assert.ok(nodes.some(n=>n.props?.testID==='hole-map-canvas'&&n.props.style.flex===1));}});

test('native configuration preserves secure source binding and existing Watch/signing relationship',()=>{const app=fs.readFileSync('ios/mobileapp/AppDelegate.swift','utf8'),module=fs.readFileSync('ios/mobileapp/SoulGolfTransientModule.swift','utf8'),pod=fs.readFileSync('ios/Podfile','utf8'),project=fs.readFileSync('ios/mobileapp.xcodeproj/project.pbxproj','utf8');assert.match(app,/SoulGolfGoogleMapsConfiguration.initialize\(\)/);assert.match(app,/Bundle.main.object\(forInfoDictionaryKey: "SoulGolfGoogleMapsAPIKey"\)/);assert.match(module,/GMSServices.openSourceLicenseInfo\(\)/);assert.match(pod,/pod 'react-native-maps\/Google'/);assert.match(project,/GoogleMapsPrivacy.bundle/);assert.match(project,/SoulwalkWatch Watch App/);assert.doesNotMatch(app,/AIza[A-Za-z0-9_-]{35}/);assert.match(fs.readFileSync('soulgolf/memberCourses/nativeGateway.ts','utf8'),/expected.publicId/);});

test('tee-to-green camera math keeps green above tee in every cardinal direction without modifying inputs',()=>{const {fitTeeToGreenCamera}=load('soulgolf/satellite/model.ts');const tee={latitude:1,longitude:1};for(const green of [{latitude:1.001,longitude:1},{latitude:.999,longitude:1},{latitude:1,longitude:1.001},{latitude:1,longitude:.999},{latitude:1.001,longitude:1.001}]){const points=[tee,green],before=JSON.stringify(points),c=fitTeeToGreenCamera(points,tee,green,390,500);assert.ok(c);const h=c.heading*Math.PI/180;const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));const dx=(green.longitude-tee.longitude)/360,dy=(merc(green.latitude)-merc(tee.latitude))/(2*Math.PI);assert.ok(dx*Math.sin(h)+dy*Math.cos(h)>0,'green projects toward screen top');assert.ok(Math.abs(dx*Math.cos(h)-dy*Math.sin(h))<1e-6,'tee-green axis is vertical');assert.equal(JSON.stringify(points),before);}assert.equal(fitTeeToGreenCamera([],tee,tee,390,500),null);assert.equal(fitTeeToGreenCamera([],tee,{latitude:NaN,longitude:1},390,500),null);});

test('hole UI renders accepted source coordinates, navigates the available holes locally and removes expired map data',()=>{
 const d=dto();d.publicId='UNIT';d.selection={holeNumber:1};d.source.fetchedAt=Date.now();d.source.displayUntil=Date.now()+60000;
 let value=d,calls=0;const map={session:{read:()=>value,subscribe:()=>()=>{}},holes:()=>value?Array.from({length:18},(_,i)=>i+1):[],selectHole:n=>{calls++;value={...d,selection:{holeNumber:n}};return true;}};
 const source=programVisualSource(390,844,undefined,{initialStates:{SatelliteCourseScreen:{0:{ready:true,reason:''}}}}),component=source.load('soulgolf/satellite/SatelliteCourseScreen.tsx').SatelliteCourseScreen;
 const props={course:{key:'UNIT',name:'UNIT',course:{demo:false,locationSource:'unit input',location:{latitude:1.2,longitude:1.2}}},map,onBack(){}};
 const all=n=>Array.isArray(n)?n.flatMap(all):!n||typeof n!=='object'?[]:[n,...all(n.props?.children)];
 let nodes=all(source.expand({type:component,props}));assert.equal(nodes.filter(n=>n.type==='NativeGoogleMap').length,1);
 for(let n=1;n<=18;n++){if(n>1)nodes.find(v=>v.props?.accessibilityLabel==='Next hole').props.onPress();nodes=all(source.expand({type:component,props}));assert.equal(value.selection.holeNumber,n);assert.equal(nodes.filter(v=>v.type==='NativeGoogleMap').length,1);}
 assert.equal(calls,17);value=null;nodes=all(source.expand({type:component,props}));assert.equal(nodes.filter(v=>v.type==='NativeGoogleMap').length,1);assert.ok(nodes.some(n=>n.type==='Text'&&[n.props.children].flat(Infinity).join('')==='Course overview'));
});

test('Riverbend portrait framing uses only the selected hole playing surfaces and tee', () => {
  const v = programVisualSource(390, 844, undefined, {env:{EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST:'true'}});
  const {riverbendGolfbertAerial, riverbendGolfbertCourseId} = v.load('soulgolf/satellite/riverbendGolfbertSandbox.ts');
  const {fitTeeToGreenCamera} = v.load('soulgolf/satellite/model.ts');
  for (const [hole, bunkerCount] of [[1, 2], [10, 3]]) {
    const {tee, green, polygons} = riverbendGolfbertAerial(riverbendGolfbertCourseId, hole);
    assert.equal(polygons.length, bunkerCount + 2);
    assert.equal(polygons.filter(p=>p.key.startsWith('Sand')).length, bunkerCount);
    assert.ok(polygons.some(p=>p.key.startsWith('Fairway')));
    assert.ok(polygons.some(p=>p.key.startsWith('Green')));
    const points = polygons.flatMap(p=>p.points);
    const portrait = fitTeeToGreenCamera(points, tee, green, 390, 498);
    const landscape = fitTeeToGreenCamera(points, tee, green, 390, 320);
    assert.ok(portrait.zoom > landscape.zoom);
    assert.equal(portrait.heading, landscape.heading);
  }
  const {holeFocusOutline, holeTarget} = v.load('soulgolf/satellite/holeFocus.ts');
  for (let hole = 1; hole <= 18; hole++) {
    const {tee, green, polygons} = riverbendGolfbertAerial(riverbendGolfbertCourseId, hole);
    assert.ok(polygons.some(p=>p.key.startsWith('Green')), `hole ${hole}`);
    const outline = holeFocusOutline(polygons.flatMap(p=>p.points), tee, green);
    assert.ok(outline.length >= 8);
    assert.ok(fitTeeToGreenCamera(outline, tee, green, 245, 498));
    const target = holeTarget(tee, green, tee);
    assert.ok(Math.abs(target.latitude - (tee.latitude + (green.latitude - tee.latitude) * .07)) < 1e-10);
    assert.ok(Math.abs(target.longitude - (tee.longitude + (green.longitude - tee.longitude) * .07)) < 1e-10);
  }
  assert.equal(riverbendGolfbertAerial(riverbendGolfbertCourseId, 19), null);
});
test('the native satellite capability check calls the Google Maps SDK on the main thread', () => {
  const module = fs.readFileSync('ios/mobileapp/SoulGolfTransientModule.swift', 'utf8');
  const satelliteConfiguration = module.slice(module.indexOf('func satelliteConfiguration'), module.indexOf('func setKeepScreenAwake'));
  assert.match(satelliteConfiguration, /DispatchQueue\.main\.async\s*\{[^}]*GMSServices\.openSourceLicenseInfo\(\)/);
});
