import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';
import {nodes} from './support/golfMountedHost.mjs';

test('exported CourseThumbnail and HoleThumbnail render only the exact numbered OSM geometry with attribution',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{directoryCourseGeometry,directoryHoleMap}=s.load('soulgolf/courseExplorer/adapters.ts'),{CourseThumbnail,HoleThumbnail}=s.load('soulgolf/courseExplorer/courseExplorer.ts'),{courseIllustrationSignature,compileCourseIllustration}=s.load('soulgolf/courseExplorer/domain/courseIllustration.ts'),{individualHoleReady}=s.load('soulgolf/courseExplorer/domain/holeFraming.ts'),{illustrationSignature,compileHoleIllustration}=s.load('soulgolf/courseExplorer/domain/holeIllustration.ts');
 const discovered=new CourseBookingDiscovery({search(){throw Error('network forbidden in fixture');}},{}).directory().courses.find(item=>item.booking.key==='stony-ford');assert.ok(discovered);
 const base={id:'public-stony-ford',name:discovered.name,city:discovered.city,state:discovered.state,holes:Array.from({length:18},(_,i)=>({number:i+1,features:[]})),tees:[],source:'OpenGolfAPI / OpenStreetMap / ODbL-1.0',demo:false};
 const layout=fairwayMapperLayout(discovered,true);assert.ok(layout);const course=directoryCourseGeometry({...discovered,course:base},layout);assert.ok(course);
 assert.match(course.holes[0].features.at(-1).properties.source,/© OpenStreetMap contributors/);
 assert.equal(course.holes[0].features.at(-1).properties.license,'ODbL-1.0');
 const cSignature=courseIllustrationSignature(course,220,136);assert.ok(cSignature);assert.ok(compileCourseIllustration(course,220,136));
 const mapping=directoryHoleMap(course.id,layout,1);assert.ok(mapping);assert.equal(mapping.courseId,course.id);assert.equal(mapping.hole,1);assert.equal(individualHoleReady(mapping),true);assert.ok(illustrationSignature(mapping,108,104));assert.ok(compileHoleIllustration(mapping,108,104));
 const renderedCourse=s.expand({type:CourseThumbnail,props:{course,width:110,height:82}});assert.ok(nodes(renderedCourse).some(node=>node.type==='SvgXml'));
 const renderedHole=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping,width:110,height:52}});assert.ok(nodes(renderedHole).some(node=>node.type==='SvgXml'));
 const wrongCourse=s.expand({type:HoleThumbnail,props:{course:{...course,id:'other-course'},holeNumber:1,mapping,width:110,height:52}});const text=nodes(wrongCourse).filter(node=>node.type==='Text').map(node=>String(node.props?.children??'')).join(' ');assert.match(text,/MAP UNAVAILABLE/);assert.ok(!nodes(wrongCourse).some(node=>node.type==='SvgXml'));
 const wrongHole=directoryHoleMap(course.id,layout,2);assert.ok(wrongHole);const mismatch=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:wrongHole,width:110,height:52}});assert.ok(!nodes(mismatch).some(node=>node.type==='SvgXml'));
 const stracka={...mapping,source:'STRACKA_INTERNAL'};assert.equal(individualHoleReady(stracka),true,'structural readiness is not renderer authorization');const denied=s.expand({type:HoleThumbnail,props:{course,holeNumber:1,mapping:stracka,width:110,height:52}});assert.ok(!nodes(denied).some(node=>node.type==='SvgXml'));
 const noGeometry={...course,holes:course.holes.map(hole=>({...hole,features:[]}))};assert.equal(courseIllustrationSignature(noGeometry,220,136),null);
});

test('thumbnail conversion keeps exact OSM path attribution and never copies nearby context shapes as hole ownership',()=>{
 const s=programVisualSource(),{CourseBookingDiscovery}=s.load('soulgolf/canonical/src/data/teeTimes/discovery.ts'),{fairwayMapperLayout}=s.load('soulgolf/fairwaymapper/layout.ts'),{directoryCourseGeometry,directoryHoleMap}=s.load('soulgolf/courseExplorer/adapters.ts');
 const discovered=new CourseBookingDiscovery({search(){}},{}).directory().courses.find(item=>item.booking.key==='otterkill'),layout=fairwayMapperLayout(discovered,true),base={id:'otterkill-public',name:discovered.name,city:discovered.city,state:discovered.state,holes:Array.from({length:18},(_,i)=>({number:i+1,features:[]})),tees:[],source:'OpenGolfAPI / OpenStreetMap / ODbL-1.0',demo:false};
 const course=directoryCourseGeometry({...discovered,course:base},layout),map=directoryHoleMap(course.id,layout,1);assert.equal(map.source,'FairwayMapper / © OpenStreetMap contributors');assert.equal(map.license,'ODbL-1.0');assert.match(map.attribution,/OpenStreetMap/);assert.equal(map.features.length,1);assert.equal(map.features[0].properties.kind,'hole');assert.equal(map.features[0].properties.assignment,'explicit');assert.equal(map.features[0].properties.hole,1);
 assert.ok(course.holes[0].features.every(feature=>feature.properties.hole===1));assert.ok(course.holes[0].features.every(feature=>feature.properties.source==='FairwayMapper / © OpenStreetMap contributors'));
 assert.equal(directoryHoleMap(course.id,{...layout,sourceURL:'https://stracka.example'},1),null);assert.equal(directoryHoleMap(course.id,{...layout,kind:'owner-osm-layout'},1),null);
});
