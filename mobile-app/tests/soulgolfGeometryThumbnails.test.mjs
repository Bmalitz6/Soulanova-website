import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';
import {nodes} from './support/golfMountedHost.mjs';

test('exported CourseThumbnail and HoleThumbnail render only the exact numbered OSM geometry with attribution',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{directoryCourseGeometry,directoryHoleMap}=s.load('soulgolf/courseExplorer/adapters.ts'),{CourseThumbnail,HoleThumbnail}=s.load('soulgolf/courseExplorer/courseExplorer.ts'),{courseIllustrationSignature,compileCourseIllustration}=s.load('soulgolf/courseExplorer/domain/courseIllustration.ts'),{individualHoleReady}=s.load('soulgolf/courseExplorer/domain/holeFraming.ts');
 const discovered=new CourseBookingDiscovery({search(){throw Error('network forbidden in fixture');}},{}).directory().courses.find(item=>item.booking.key==='stony-ford');assert.ok(discovered);
 const base={id:'public-stony-ford',name:discovered.name,city:discovered.city,state:discovered.state,holes:Array.from({length:18},(_,i)=>({number:i+1,features:[]})),tees:[],source:'OpenGolfAPI / OpenStreetMap / ODbL-1.0',demo:false};
 const layout=fairwayMapperLayout(discovered,true);assert.ok(layout);const course=directoryCourseGeometry({...discovered,course:base},layout);assert.ok(course);
 assert.match(course.holes[0].features.at(-1).properties.source,/© OpenStreetMap contributors/);
 assert.equal(course.holes[0].features.at(-1).properties.license,'ODbL-1.0');
 const cSignature=courseIllustrationSignature(course,220,136);assert.ok(cSignature);assert.ok(compileCourseIllustration(course,220,136));
 const mapping=directoryHoleMap(course.id,layout,1,null,discovered.key);assert.ok(mapping);assert.equal(mapping.courseId,course.id);assert.equal(mapping.hole,1);assert.equal(individualHoleReady(mapping),true);
 const renderedCourse=s.expand({type:CourseThumbnail,props:{course,width:110,height:82}});assert.ok(nodes(renderedCourse).some(node=>node.type==='SvgXml'));
 const renderedHole=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping,width:110,height:52}});assert.ok(!nodes(renderedHole).some(node=>node.type==='SvgXml'));assert.ok(nodes(renderedHole).some(node=>/geometry unavailable/.test(node.props?.accessibilityLabel??'')),'a path alone does not satisfy complete hole-art requirements');
 const wrongCourse=s.expand({type:HoleThumbnail,props:{course:{...course,id:'other-course'},holeNumber:1,mapping,width:110,height:52}});assert.ok(nodes(wrongCourse).some(node=>/geometry unavailable/.test(node.props?.accessibilityLabel??'')));assert.ok(!nodes(wrongCourse).some(node=>node.type==='SvgXml'));
 const wrongHole=directoryHoleMap(course.id,layout,2,null,discovered.key);assert.ok(wrongHole);const mismatch=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:wrongHole,width:110,height:52}});assert.ok(!nodes(mismatch).some(node=>node.type==='SvgXml'));
 const stracka={...mapping,source:'STRACKA_INTERNAL'};assert.equal(individualHoleReady(stracka),true,'structural readiness is not renderer authorization');const denied=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:stracka,width:110,height:52}});assert.ok(!nodes(denied).some(node=>node.type==='SvgXml'));
 const noGeometry={...course,holes:course.holes.map(hole=>({...hole,features:[]}))};assert.equal(courseIllustrationSignature(noGeometry,220,136),null);
});

test('HoleThumbnail renders only when the exact hole has explicit fairway, green, and tee geometry',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{HoleThumbnail}=s.load('soulgolf/courseExplorer/courseExplorer.ts'),{directoryHoleMap}=s.load('soulgolf/courseExplorer/adapters.ts'),discovered=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(item=>item.booking.key==='stony-ford'),layout=fairwayMapperLayout(discovered,true),course={id:'stony-map',name:'Stony Ford',demo:false,holes:[{number:1,features:[]}],tees:[]},source='FairwayMapper / © OpenStreetMap contributors',license='ODbL-1.0',origin=[-74.2261,41.4637],ring=(x,y)=>[[[x,y],[x+.00002,y],[x+.00002,y+.00002],[x,y+.00002],[x,y]]],feature=(kind,geometry)=>({type:'Feature',geometry,properties:{kind,hole:1,source,license,assignment:'explicit'}});
 const path=feature('hole',{type:'LineString',coordinates:[origin,[-74.2262,41.4629]]}),fairway=feature('fairway',{type:'Polygon',coordinates:ring(origin[0],origin[1])}),green=feature('green',{type:'Polygon',coordinates:ring(-74.2262,41.4629)}),tee=feature('tee',{type:'Point',coordinates:origin});
 const incompleteCourse={...course,holes:[{number:1,features:[path,fairway]}]},incomplete=directoryHoleMap(course.id,layout,1,incompleteCourse,discovered.key);assert.ok(incomplete);assert.equal(incomplete.features.length,2);
 const partial=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:incomplete}});assert.ok(!nodes(partial).some(node=>node.type==='SvgXml'));
 const readyCourse={...course,holes:[{number:1,features:[path,fairway,green,tee]}]},ready=directoryHoleMap(course.id,layout,1,readyCourse,discovered.key);assert.ok(ready);assert.equal(ready.features.length,4);
 const complete=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:ready}});assert.ok(nodes(complete).some(node=>node.type==='SvgXml'),'complete exact associations produce an illustrated hole thumbnail');
 const wrongCourse=directoryHoleMap('other',layout,1,readyCourse,discovered.key);assert.equal(wrongCourse,null);
});

test('thumbnail conversion keeps exact OSM path attribution and never copies nearby context shapes as hole ownership',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{directoryCourseGeometry,directoryHoleMap}=s.load('soulgolf/courseExplorer/adapters.ts');
 const discovered=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(item=>item.booking.key==='otterkill'),layout=fairwayMapperLayout(discovered,true),base={id:'otterkill-public',name:discovered.name,city:discovered.city,state:discovered.state,holes:Array.from({length:18},(_,i)=>({number:i+1,features:[]})),tees:[],source:'OpenGolfAPI / OpenStreetMap / ODbL-1.0',demo:false};
 const course=directoryCourseGeometry({...discovered,course:base},layout),map=directoryHoleMap(course.id,layout,1,null,discovered.key);assert.equal(map.source,'FairwayMapper / © OpenStreetMap contributors');assert.equal(map.license,'ODbL-1.0');assert.match(map.attribution,/OpenStreetMap/);assert.equal(map.features.length,1);assert.equal(map.features[0].properties.kind,'hole');assert.equal(map.features[0].properties.assignment,'explicit');assert.equal(map.features[0].properties.hole,1);
 assert.ok(course.holes[0].features.every(feature=>feature.properties.hole===1));assert.ok(course.holes[0].features.every(feature=>feature.properties.source==='FairwayMapper / © OpenStreetMap contributors'));
 assert.equal(directoryHoleMap(course.id,{...layout,sourceURL:'https://stracka.example'},1,null,discovered.key),null);assert.equal(directoryHoleMap(course.id,{...layout,kind:'owner-osm-layout'},1,null,discovered.key),null);
});

test('Stony Ford directory data restores an attributed illustrated course thumbnail without claiming line-only hole surface art',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{directoryCourseGeometry,directoryHoleMap}=s.load('soulgolf/courseExplorer/adapters.ts'),{compileCourseIllustration}=s.load('soulgolf/courseExplorer/domain/courseIllustration.ts'),{HoleThumbnail}=s.load('soulgolf/courseExplorer/courseExplorer.ts');
 const discovered=new CourseBookingDiscovery({search(){throw Error('network forbidden');}},{}).directory().courses.find(item=>item.booking.key==='stony-ford');assert.ok(discovered);
 const layout=fairwayMapperLayout(discovered,true),base={id:'stony-ford-public',name:discovered.name,city:discovered.city,state:discovered.state,holes:Array.from({length:18},(_,i)=>({number:i+1,features:[]})),tees:[],source:'OpenGolfAPI / OpenStreetMap / ODbL-1.0',demo:false};
 const course=directoryCourseGeometry({...discovered,course:base},layout),illustration=compileCourseIllustration(course,220,164);assert.ok(illustration);assert.equal(illustration.holeCount,18);assert.match(illustration.attribution,/OpenStreetMap.*ODbL/);assert.match(illustration.svg,/<path/);
 const first=course.holes[0].features.find(feature=>feature.properties.kind==='hole');assert.ok(first);assert.equal(first.properties.hole,1);assert.equal(first.properties.assignment,'explicit');
 const surface={...first,type:'Feature',geometry:{type:'Polygon',coordinates:[[[-74.24,41.48],[-74.2401,41.48],[-74.2401,41.4801],[-74.24,41.48]]]},properties:{...first.properties,kind:'fairway'}};
 const preserved=directoryCourseGeometry({...discovered,course:{...base,holes:base.holes.map((hole,index)=>index===0?{...hole,features:[surface]}:hole)}},layout);assert.ok(preserved.holes[0].features.includes(surface),'refreshing OSM path does not discard pre-existing mapped surfaces');
 const pathOnly=directoryHoleMap(course.id,layout,1,null,discovered.key),rendered=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:pathOnly,width:100,height:52}});assert.ok(!nodes(rendered).some(node=>node.type==='SvgXml'));assert.ok(nodes(rendered).some(node=>/geometry unavailable/.test(node.props?.accessibilityLabel??'')),'unassociated nearby surfaces are not presented as hole-owned illustration');
});

test('ordinary member course-selection path shows FairwayMapper Hole 1 thumbnail and the mapped front and back nines without owner layouts or STRACKA cache',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{MemberCoursesScreen}=s.load('soulgolf/memberCourses/MemberCoursesScreen.tsx');
 const course=new CourseBookingDiscovery({search(){throw Error('network forbidden');}},{}).directory().courses.find(item=>item.booking.key==='stony-ford'),flow={subscribe(){return()=>{};},getSnapshot(){return{view:'map',selected:course,map:null,hidden:false,busy:false,loading:false};},back(){},discoveryCandidate(){return null;},resumeRound(){throw Error('not used');}};
 const props={flow,ownerLayoutsAllowed:false,targetMemberScope:'fixture-member',currentMember:()=> 'fixture-member',memberSessionCurrent:()=>true,onBack(){}};
 const render=()=>nodes(s.expand({type:MemberCoursesScreen,props}));
 const rendered=render();
 assert.equal(rendered.filter(node=>/^hole-row-\d+$/.test(node.props?.testID??'')).length,9);
 rendered.find(node=>node.props?.accessibilityLabel==='Back 9').props.onPress();
 assert.ok(render().some(node=>node.props?.testID==='hole-row-18'),'the cold course can load the back nine');
 assert.ok(rendered.some(node=>node.props?.accessibilityLabel==='Manual Scoring'),'a course without an authorized scorecard offers manual scoring');
 assert.ok(!rendered.some(node=>node.props?.testID==='start-round-from-course'),'public imagery cannot authorize STRACKA scoring');

 const thumbnail=rendered.find(node=>node.props?.testID==='fairwaymapper-hole-thumbnail-1');assert.ok(thumbnail,'Hole 1 uses the existing FairwayMapper perspective renderer');
 assert.match(thumbnail.props.accessibilityLabel,/approximate OSM vector layout via FairwayMapper, not aerial photography/);
 assert.ok(rendered.some(node=>typeof node.type==='string'&&node.type==='Text'&&JSON.stringify(node.props?.children??'').includes('OpenStreetMap contributors')),'visible OSM/FairwayMapper attribution remains in the member screen');
});

test('unmapped course cards use one labeled portrait sample without requesting satellite imagery',()=>{
 const s=programVisualSource();
 const {CourseThumbnail}=s.load('soulgolf/memberCourses/CourseThumbnail.tsx');
 const render=(course,active)=>nodes(s.expand({type:CourseThumbnail,props:{course,active}}));
 const cards=[{key:'missing-a',name:'Riverside Golf'},{key:'missing-b',name:'Meadow Club'}];
 const results=cards.map(card=>render({...card,city:'Ottawa',state:'ON',source:'course-api'},true));
 for(const rows of results){
  const sample=rows.find(node=>node.props?.testID==='sample-course-thumbnail');
  assert.ok(sample.props.style.height>sample.props.style.width);
  assert.match(sample.props.accessibilityLabel,/map unavailable.*sample map/i);
  const label=rows.find(node=>node.props?.children?.includes?.('Sample map · © OSM'));
  assert.equal(label.props.style.fontSize,8);
  assert.ok(!rows.some(node=>node.type==='NativeGoogleMap'));
 }
 const artwork=rows=>rows.find(node=>node.type==='polyline').props.points;
 assert.equal(artwork(results[0]),artwork(results[1]));
 const {CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts');
 const mapped=new CourseBookingDiscovery({search(){throw Error('network forbidden');}},{}).directory().courses.find(row=>row.booking?.key==='stony-ford');
 const preferred=render(mapped,true);
 assert.ok(preferred.some(node=>node.props?.testID==='fairwaymapper-hole-thumbnail-1'));
 assert.ok(!preferred.some(node=>node.props?.testID==='sample-course-thumbnail'));
});
