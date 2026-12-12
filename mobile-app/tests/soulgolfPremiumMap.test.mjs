import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {programVisualSource} from './support/programVisualSource.mjs';

const cache=new Map();
function load(file){
  file=path.resolve(file);if(cache.has(file))return cache.get(file);
  const module={exports:{}};cache.set(file,module.exports);
  new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>load(path.resolve(path.dirname(file),id+'.ts')),module,module.exports);
  cache.set(file,module.exports);return module.exports;
}
const {validArea,fitMap,fromLicensedOutlines}=load('soulgolf/premiumMap/geometry.ts');
const {originalMapFixture}=load('tests/fixtures/premiumMap.ts');
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):!n||typeof n!=='object'?[]:[n,...nodes(n.props?.children)];
test('premium area validator rejects open, self-crossing, touching, duplicate, degenerate and nonfinite rings without repair',()=>{
  assert.ok(validArea([[0,0],[4,0],[4,4],[2,2],[0,4],[0,0]]));
  assert.ok(validArea([[0,0],[1,0],[1,1],[0,1],[0,0]].map(([x,y])=>[-74+x*.00001,41+y*.00001])));
  for(const ring of [ [[0,0],[4,0],[4,4]],[[0,0],[4,4],[0,4],[4,0],[0,0]],[[0,0],[1,0],[2,0],[0,0]],[[0,0],[4,0],[4,4],[4,0],[0,0]],[[0,0],[Infinity,0],[4,4],[0,0]] ]){const before=JSON.stringify(ring);assert.equal(validArea(ring),false);assert.equal(JSON.stringify(ring),before);}
});
test('all original offline area fixtures validate; licensed traces remain unfilled even with forged areaReviewed flags',()=>{
  const f=originalMapFixture(),scene=fitMap(f.input,390,480);assert.ok(scene.features.filter(x=>x.fillAllowed).length>=7);
  assert.ok(scene.features.filter(x=>['path','boundary'].includes(x.kind)).every(x=>!x.fillAllowed));
  assert.ok(fitMap({...f.input,source:'licensed-outlines'},390,480).features.every(x=>!x.fillAllowed));
  const open={...f.input,features:f.input.features.map(x=>({...x,points:x.points.slice(0,-1)}))};assert.ok(fitMap(open,390,480).features.every(x=>!x.fillAllowed));
});
test('18-hole viewport fit preserves every source vertex/order and remains inside small/medium/large bounds',()=>{
  for(let hole=1;hole<=18;hole++)for(const [width,height] of [[288,360],[358,490],[398,540]]){
    const fixture=originalMapFixture(hole),before=JSON.stringify(fixture.input);
    const scene=fitMap(fixture.input,width,height);assert.equal(JSON.stringify(fixture.input),before);
    for(const f of scene.features){assert.equal(f.points.length,fixture.input.features.find(v=>v.id===f.id).points.length);assert.ok(f.points.every(([x,y])=>x>=31.99&&x<=width-31.99&&y>=31.99&&y<=height-31.99));}
    assert.ok(Number.isFinite(scene.northRotation));assert.equal(fitMap(fixture.input,width,height,true).northRotation,0);
  }
});
test('renderer bounds reject overflow and nonfinite chains; empty data never creates a substitute course',()=>{
  assert.throws(()=>fitMap(originalMapFixture().input,20,400),/VIEWPORT/);
  assert.throws(()=>fitMap({source:'licensed-outlines',features:Array.from({length:2001},()=>({points:[]}))},300,400),/FEATURE_LIMIT/);
  const scene=fitMap({source:'licensed-outlines',features:[{id:'bad',kind:'green',areaReviewed:true,points:[[NaN,1],[2,3]]}]},300,400);assert.equal(scene.features.length,0);assert.equal(scene.rejected,1);
});
test('current native contract adapter preserves named source chains and never grants polygon or rough-area authority',()=>{
  const dto={sourceClass:'STRACKA_INTERNAL',outlines:[{sourceItemIndex:2,sourceShapeIndex:1,sourceType:'GreenTrace',fill:'none',points:[{latitude:40,longitude:-74},{latitude:40.001,longitude:-74},{latitude:40,longitude:-74}]}]};const before=JSON.stringify(dto),input=fromLicensedOutlines(dto);
  assert.equal(input.source,'licensed-outlines');assert.equal(input.features[0].kind,'green');assert.equal(input.features[0].areaReviewed,false);assert.equal(input.features[0].points.length,3);assert.equal(JSON.stringify(dto),before);assert.ok(fitMap(input,300,400).features.every(f=>!f.fillAllowed));
});
test('actual source component exposes 18 accessible holes, fit/zoom/orientation and readable unavailable facts',()=>{
  const source=programVisualSource(390,844),component=source.load('soulgolf/premiumMap/SoulGolfCourseMap.tsx').SoulGolfCourseMap,fixture=originalMapFixture(7,false),chosen=[];
  const element={type:component,props:{...fixture,width:358,height:490,onHole:n=>chosen.push(n),onBack(){}}};
  let tree=source.expand(element),all=nodes(tree);
  for(let n=1;n<=18;n++){const button=all.find(x=>x.props?.accessibilityLabel==='Hole '+n&&x.type==='Pressable');assert.ok(button);button.props.onPress();}assert.deepEqual(chosen,Array.from({length:18},(_,i)=>i+1));
  const zoom=all.find(x=>x.props?.accessibilityLabel==='Zoom in');zoom.props.onPress();tree=source.expand(element);assert.match(nodes(tree).find(x=>x.type==='g').props.transform,/scale\(1.5\)/);
  nodes(tree).find(x=>x.props?.accessibilityLabel==='Fit entire hole').props.onPress();tree=source.expand(element);assert.match(nodes(tree).find(x=>x.type==='g').props.transform,/scale\(1\)/);
  const text=nodes(tree).filter(n=>n.type==='Text').flatMap(n=>n.props.children).filter(x=>typeof x==='string'||typeof x==='number').join(' ');assert.match(text,/Fictional layout.*not phone GPS/);assert.doesNotMatch(text,/412/);assert.doesNotMatch(text,/GOLF_COURSE_|Enable maps|gpsItems|credit/i);
});
test('original map fixtures are isolated from all shipped member modules; auto-import still requires full signed approval',()=>{
  const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
  for(const f of walk('soulgolf').filter(f=>/\.tsx?$/.test(f)))assert.doesNotMatch(fs.readFileSync(f,'utf8'),/tests\/fixtures|originalMapFixture/);
  const swift=fs.readFileSync('native/SoulGolfMemberCourses.swift','utf8');assert.doesNotMatch(swift,/UIAlertController|Enable maps/);assert.match(swift,/approval\["approved"\] as\? Bool==true/);assert.match(swift,/try verifiedPolicies\(packet,base:p\)/);assert.match(swift,/self\.now<importBy/);assert.match(swift,/deliveryReady/);
});

test('normal member copy never echoes technical codes, signature details, credentials or arbitrary server text',()=>{const {courseFeedback}=load('soulgolf/premiumMap/presentation.ts');for(const input of ['GOLF_COURSE_LAYOUT_AMBIGUOUS', 'signed policy expired', 'installation scope mismatch', 'unexpected PRIVATE-TEST-STRING']){const text=courseFeedback(input);assert.doesNotMatch(text,/GOLF_|signature|signed|scope|PRIVATE-TEST|policy/);}assert.match(courseFeedback('Location permission denied'),/city or ZIP/);assert.match(courseFeedback('Server allowance already used'),/No repeat/);});

test('existing fictional map adapter uses only original normalized demo geometry, and rejects real or expired inputs',()=>{const {fromExistingFictionalHole}=load('soulgolf/premiumMap/demoPresentation.ts');const hole={number:1,features:[{type:'Feature',geometry:{type:'Polygon',coordinates:[[[10,10],[10.001,10],[10.001,10.001],[10,10.001],[10,10]]]},properties:{kind:'fairway',hole:1,source:'DEMO original',license:'CC0-1.0'}}]};const before=JSON.stringify(hole);assert.equal(fromExistingFictionalHole('REAL-COURSE',hole,1,100).features.length,0);assert.equal(fromExistingFictionalHole('DEMO:COURSE',hole,100,100).features.length,0);assert.ok(fromExistingFictionalHole('DEMO:COURSE',hole,1,100).features[0].areaReviewed);assert.equal(JSON.stringify(hole),before);const foreign={...hole,features:hole.features.map(x=>({...x,properties:{...x.properties,hole:2}}))};assert.equal(fromExistingFictionalHole('DEMO:COURSE',foreign,1,100).features.length,0);});

test('missing or consumed detailed source data never claims the independent satellite map is unavailable',()=>{const {courseFeedback}=load('soulgolf/premiumMap/presentation.ts');for(const input of ['signed policy expired','installation scope mismatch','Verified course-map delivery is not available for this course yet.','This course download has already been attempted. No repeat download will be made.','Course data cleared when the app entered the background.']){const copy=courseFeedback(input);assert.match(copy,/Detailed hole data/);assert.match(copy,/Satellite imagery remains available/);assert.doesNotMatch(copy,/Course maps are unavailable|signature|scope|policy/);}assert.match(courseFeedback('Location permission denied'),/city or ZIP/);assert.match(courseFeedback('Member session changed'),/Sign in/);});
