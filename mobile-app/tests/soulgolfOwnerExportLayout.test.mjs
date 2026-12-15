import test from 'node:test';import assert from 'node:assert/strict';import {programVisualSource} from './support/programVisualSource.mjs';
const load=()=>programVisualSource().load('soulgolf/satellite/ownerExportLayout.ts');
const course={key:'LOCAL-IDENTITY',name:'The Country Club at Otterkill',city:'Campbell Hall',state:'NY',zip:'10916',source:'LOCAL DISCOVERY',course:{id:'LOCAL-IDENTITY',demo:false}};
const all=n=>Array.isArray(n)?n.flatMap(all):!n||typeof n!=='object'?[]:[n,...all(n.props?.children)];
test('existing owner export supplies eighteen distinct numbered path cameras without GPS targets',()=>{const {ownerExportLayout,ownerLayoutCamera}=load(),layout=ownerExportLayout(course,true);assert.equal(layout.kind,'owner-osm-layout');assert.deepEqual(layout.holeNumbers,Array.from({length:18},(_,i)=>i+1));const cameras=layout.holeNumbers.map(n=>ownerLayoutCamera(layout,n,390,500));assert.equal(new Set(cameras.map(c=>JSON.stringify(c))).size,18);assert.ok(cameras.every(c=>Number.isFinite(c.zoom)&&Number.isFinite(c.heading)));assert.match(layout.attribution,/OpenStreetMap.*ODbL/);assert.equal(ownerLayoutCamera(layout,19,390,500),null);assert.equal('targets' in layout,false);});
test('owner export is denied outside Development owner and for conflicting identity',()=>{const {ownerExportLayout}=load();assert.equal(ownerExportLayout(course),null);for(const c of [{...course,name:'Stony Ford Golf Course'},{...course,state:'CA'},{...course,zip:'99999'},{...course,course:{...course.course,demo:true}},{...course,course:{...course.course,osmRef:{type:'way',id:1}}}])assert.equal(ownerExportLayout(c,true),null);});
test('all paths preserve existing inverse geographic transform and source hash',()=>{const src=programVisualSource(),{ownerExportLayout}=src.load('soulgolf/satellite/ownerExportLayout.ts'),{holes}=src.load('soulgolf/canonical/src/data/otterkill/assets.ts'),{toCoordinate}=src.load('soulgolf/canonical/src/domain/otterkill/domain.ts'),layout=ownerExportLayout(course,true);for(const asset of holes){assert.equal(asset.geometry.sourceHash,layout.sourceHash);assert.deepEqual(layout.paths.get(asset.number),asset.geometry.line.map(([x,y])=>toCoordinate({x,y},asset.geometry.view)));}});
test('Hole List exposes eighteen tappable rows without STRACKA or invented scorecards',()=>{const src=programVisualSource(),{ownerExportLayout}=src.load('soulgolf/satellite/ownerExportLayout.ts'),List=src.load('soulgolf/satellite/CourseHoleList.tsx').CourseHoleList,selected=[];const nodes=all(src.expand({type:List,props:{course,map:null,layout:ownerExportLayout(course,true),onBack(){},onOverview(){},onHole:n=>selected.push(n)}})),list=nodes.find(n=>n.type==='FlatList');assert.equal(list.props.data.length,18);for(const n of list.props.data){const row=src.expand(list.props.renderItem({item:n}));assert.equal(row.props.testID,'hole-row-'+n);row.props.onPress();const text=all(row).filter(n=>n.type==='Text').flatMap(n=>n.props.children).join(' ');assert.match(text,/Par\s+—/);assert.match(text,/Hcp\s+—/);}assert.equal(selected.length,18);});
test('individual satellite navigation draws only the verified path for each numbered hole',()=>{
 const src=programVisualSource(390,844,undefined,{initialStates:{SatelliteCourseScreen:{0:{ready:true,reason:''}}}});
 const {ownerExportLayout,ownerLayoutCamera}=src.load('soulgolf/satellite/ownerExportLayout.ts');
 const Screen=src.load('soulgolf/satellite/SatelliteCourseScreen.tsx').SatelliteCourseScreen;
 const layout=ownerExportLayout(course,true),props={course,map:null,layout,onBack(){}};
 for(let n=1;n<=18;n++){
  const nodes=all(src.expand({type:Screen,props}));
  const counter=nodes.find(v=>v.props?.accessibilityLabel==='Hole counter');
  assert.equal(counter.props.children.join(''),String(n).padStart(2,'0')+' of 18');
  const map=nodes.find(v=>v.type==='NativeGoogleMap');
  assert.ok(map);
  const overlays=map.props.children.filter(Boolean);
  assert.equal(overlays.length,1,'only the selected source path is drawn');
  assert.equal(overlays[0].type,'NativeGooglePolyline');
  assert.deepEqual(overlays[0].props.coordinates,layout.paths.get(n));
  assert.deepEqual(map.props.initialCamera,ownerLayoutCamera(layout,n,358,594));
  assert.equal(nodes.some(v=>v.props?.accessibilityLabel==='Green distance summary'),false);
  if(n<18)nodes.find(v=>v.props?.accessibilityLabel==='Next hole').props.onPress();
 }
});
test('course thumbnail uses verified geometry or a labeled map-unavailable illustration, never unrelated satellite imagery',()=>{const src=programVisualSource(),{CourseThumbnail}=src.load('soulgolf/memberCourses/CourseThumbnail.tsx');const tree=src.expand({type:CourseThumbnail,props:{course,active:false}}),nodes=all(tree);assert.ok(nodes.some(n=>/map unavailable/.test(n.props?.accessibilityLabel??'')));assert.equal(nodes.some(n=>n.type==='Image'),false);assert.equal(nodes.some(n=>n.type==='NativeGoogleMap'),false);});
test('discovery rows publish independently of thumbnails and limit visible native thumbnail views',async()=>{const {default:fs}=await import('node:fs');const view=fs.readFileSync('soulgolf/memberCourses/CourseSelectionView.tsx','utf8'),thumb=fs.readFileSync('soulgolf/memberCourses/CourseThumbnail.tsx','utf8');assert.match(view,/<FlatList/);assert.match(view,/slice\(0,3\)/);assert.match(view,/active=\{visible.includes\(course.key\)\}/);assert.doesNotMatch(view,/await|fetch\(|getCurrentPosition/);assert.doesNotMatch(thumb,/takeSnapshot|cacheEnabled|\/maps\/api\/|AsyncStorage|fetch\(/);});

test('all eighteen hole maps fit the measured screen space and keep the camera locked',()=>{
 const src=programVisualSource(390,844,undefined,{initialStates:{SatelliteCourseScreen:{0:{ready:true,reason:''}}}});
 const {ownerExportLayout,ownerLayoutCamera}=src.load('soulgolf/satellite/ownerExportLayout.ts');
 const Screen=src.load('soulgolf/satellite/SatelliteCourseScreen.tsx').SatelliteCourseScreen;
 const layout=ownerExportLayout(course,true);
 const props={course,map:null,layout,onBack(){}};
 const render=()=>all(src.expand({type:Screen,props}));
 const layoutEvent=(width,height,y=0)=>({nativeEvent:{layout:{width,height,x:0,y}}});

 const initial=render();
 initial.find(view=>view.props?.testID==='soulgolf-hole-scroll').props.onLayout(layoutEvent(390,684));
 initial.find(view=>view.props?.testID==='hole-map-row').props.onLayout(layoutEvent(366,514,146));
 const measured=render();
 assert.equal(measured.find(view=>view.props?.testID==='hole-map-row').props.style.height,522);
 measured.find(view=>view.props?.testID==='hole-map-canvas').props.onLayout(layoutEvent(320,522));

 for(const number of layout.holeNumbers){
  const nodes=render();
  const map=nodes.find(view=>view.type==='NativeGoogleMap');
  assert.equal(map.props.style.height,522);
  assert.deepEqual(map.props.initialCamera,ownerLayoutCamera(layout,number,320,522));
  assert.equal(map.props.scrollEnabled,false);
  assert.equal(map.props.zoomEnabled,false);
  if(number<layout.holeNumbers.length)nodes.find(view=>view.props?.accessibilityLabel==='Next hole').props.onPress();
 }
});
