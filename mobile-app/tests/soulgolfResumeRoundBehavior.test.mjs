import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';

const source=programVisualSource(390,844);
const {createMemberCourseFlow}=source.load('soulgolf/memberCourses/flow.ts');
const course={key:'stony-3182',name:'Stony Ford Golf Course',city:'Campbell Hall',state:'NY',source:'course-api',course:{id:3182}};
const selection={publicId:'2XS4FGGP',courseId:3182,teeId:497961,hole:4};

test('Resume restores saved course, tee and current hole through normal map opening path',async()=>{
 let selectedHole=1,selectedCourse=3182,selectedTee=497961,receives=0;
 const complete={read:()=>({publicId:selection.publicId,holeNumber:selectedHole,courseId:selectedCourse,teeId:selectedTee,holeNumbers:Array.from({length:18},(_,i)=>i+1)}),selectCourse:id=>(selectedCourse=id,true),selectTee:id=>(selectedTee=id,true),readHole:n=>({holeNumber:n}),subscribe:()=>()=>{}};
 const map={complete,session:{read:()=>null},holes:()=>Array.from({length:18},(_,i)=>i+1),selectHole:n=>(selectedHole=n,n>=1&&n<=18),clear(){},dispose(){},classification:'STRACKA_INTERNAL',courseName:course.name};
 const flow=createMemberCourseFlow({member:'member-1',currentMember:()=> 'member-1',verify:async()=>{},foreground:()=>true,provider:{id:'LOCAL',directory:()=>({courses:[course],note:''}),search:async()=>({courses:[course],note:''})},nearby:async()=>({latitude:0,longitude:0}),geometry:{selectionIdentity:()=>`reviewed-directory:${selection.publicId}`,readiness:async()=>({ready:true,ticket:'local-ticket',reason:''}),receive:async()=>{receives++;return map;},clear(){},dispose(){}}});
 try{
  assert.equal(await flow.resumeRound(selection),true);
  assert.equal(receives,1,'reuses manual flow.open authorized map-opening operation');
  assert.equal(flow.getSnapshot().view,'satellite');
  assert.equal(flow.getSnapshot().selected,course);
  assert.equal(flow.getSnapshot().map,map);
  assert.equal(selectedCourse,3182);assert.equal(selectedTee,497961);assert.equal(selectedHole,4);
 }finally{flow.dispose();}
});

test('course resume does not silently fall back while its asynchronous map is opening',()=>{
 const raw=source.load('soulgolf/memberCourses/MemberCoursesScreen.tsx').MemberCoursesScreen.toString();
 assert.match(raw,/resumeRoundRequest\s*&&\s*state\.view\s*!==\s*'satellite'\s*&&\s*state\.view\s*!==\s*'map'/);
 assert.match(raw,/resume-round-opening/);
 assert.match(raw,/resumeNotice\s*\?\?\s*message/);
});

test('clearing a successful Resume request cannot launch nearby search over the active map',async()=>{
 const {createInitialNearbyDiscoveryGate}=source.load('soulgolf/memberCourses/MemberCoursesScreen.tsx');
 const shouldSearch=createInitialNearbyDiscoveryGate();let nearbySearches=0,receives=0,selectedHole=1;
 const complete={read:()=>({publicId:selection.publicId,holeNumber:selectedHole,courseId:3182,teeId:497961,holeNumbers:Array.from({length:18},(_,i)=>i+1)}),selectCourse:()=>true,selectTee:()=>true,readHole:n=>({holeNumber:n}),subscribe:()=>()=>{}};
 const map={complete,session:{read:()=>null},holes:()=>Array.from({length:18},(_,i)=>i+1),selectHole:n=>(selectedHole=n,n>=1&&n<=18),clear(){},dispose(){},classification:'STRACKA_INTERNAL',courseName:course.name};
 const flow=createMemberCourseFlow({member:'member-1',currentMember:()=> 'member-1',verify:async()=>{},foreground:()=>true,provider:{id:'LOCAL',directory:()=>({courses:[course],note:''}),search:async()=>{nearbySearches++;return{courses:[course],note:''};}},nearby:async()=>({latitude:0,longitude:0}),geometry:{selectionIdentity:()=>`reviewed-directory:${selection.publicId}`,readiness:async()=>({ready:true,ticket:'local-ticket',reason:''}),receive:async()=>{receives++;return map;},clear(){},dispose(){}}});
 // Reproduce the physical flow lifecycle: Resume mounts the course screen,
 // its first discovery effect races restoration, then the host consumes the
 // completed request. No second directory transition may replace the map.
 try{
 assert.equal(shouldSearch(flow,true),false,'resume mount must suppress initial directory search');
 assert.equal(await flow.resumeRound(selection),true);
 assert.equal(flow.getSnapshot().view,'satellite');
 assert.equal(shouldSearch(flow,false),false,'consuming Resume must not run discovery a second time');
 assert.equal(nearbySearches,0);
 assert.equal(receives,1);assert.equal(selectedHole,4);
 assert.equal(flow.getSnapshot().view,'satellite','the opened active-hole map remains selected');
 }finally{flow.dispose();}
 const browsingGate=createInitialNearbyDiscoveryGate(),browsingFlow={view:'results'};
 assert.equal(browsingGate(browsingFlow,false),true,'ordinary course browsing starts nearby discovery');
 assert.equal(browsingGate(browsingFlow,false),false,'ordinary browsing starts only one initial search');
});

test('Home Resume Round button restores its saved identity and navigates to the active map hole',async()=>{
 const clubhouse=source.load('soulgolf/SoulGolfClubhouse.tsx').SoulGolfClubhouse;
 let requested=null,selectedHole=1,receives=0;
 const tree=source.expand({type:clubhouse,props:{enabled:true,onChoose(){},activeRound:{roundId:'round-stony-1',courseName:course.name,hole:4,par:4,source:'account'},onResumeRound:id=>{requested=id;}}});
 const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'?[n,...nodes(n.props?.children)]:[];
 const resume=nodes(tree).find(n=>n.props?.testID==='resume-round');assert.ok(resume);resume.props.onPress();assert.equal(requested,'round-stony-1');
 const complete={read:()=>({publicId:selection.publicId,holeNumber:selectedHole,courseId:3182,teeId:497961,holeNumbers:Array.from({length:18},(_,i)=>i+1)}),selectCourse:()=>true,selectTee:()=>true,readHole:n=>({holeNumber:n}),subscribe:()=>()=>{}};
 const map={complete,session:{read:()=>null},holes:()=>Array.from({length:18},(_,i)=>i+1),selectHole:n=>(selectedHole=n,n>=1&&n<=18),clear(){},dispose(){},classification:'STRACKA_INTERNAL',courseName:course.name};
 const flow=createMemberCourseFlow({member:'member-1',currentMember:()=> 'member-1',verify:async()=>{},foreground:()=>true,provider:{id:'LOCAL',directory:()=>({courses:[course],note:''}),search:async()=>({courses:[course],note:''})},nearby:async()=>({latitude:0,longitude:0}),geometry:{selectionIdentity:()=>`reviewed-directory:${selection.publicId}`,readiness:async()=>({ready:true,ticket:'local-ticket',reason:''}),receive:async()=>{receives++;return map;},clear(){},dispose(){}}});
 try{assert.equal(await flow.resumeRound(selection),true);assert.equal(receives,1);assert.equal(flow.getSnapshot().view,'satellite');assert.equal(flow.getSnapshot().selected,course);assert.equal(selectedHole,4);}finally{flow.dispose();}
});

test('a failed Resume stays in round recovery instead of presenting the course directory',()=>{
 const {MemberCoursesScreen}=source.load('soulgolf/memberCourses/MemberCoursesScreen.tsx');
 const flow={subscribe:()=>()=>{},getSnapshot:()=>({view:'results',hidden:false,radiusAvailable:true,filters:{},results:[course],busy:false,searching:false,searched:true,message:'',searchError:'',selected:null,map:null,courseOutcomes:{}})};
 const tree=source.expand({type:MemberCoursesScreen,props:{flow,resumeRoundRequest:{requestId:'resume-1',selection},resumeNotice:'Saved round retained; details unavailable.',onRetryResumeRoundRequest(){},onResumeRoundRequestHandled(){}}});
 const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'?[n,...nodes(n.props?.children)]:[];
 assert.ok(nodes(tree).some(n=>n.props?.testID==='resume-round-error'));
 assert.ok(!nodes(tree).some(n=>n.props?.testID==='member-course-flow'));
});

test('Resume restores and verifies the saved back-nine card before publishing the active hole',async()=>{
 let hole=1,back=999;
 const saved={...selection,backTeeId:'497962',hole:12};
 const complete={read:()=>({publicId:saved.publicId,courseId:3182,teeId:hole<10?497961:back,holeNumber:hole,holeNumbers:Array.from({length:18},(_,i)=>i+1),roundNines:{schemaVersion:'soulgolf.round-nines.v1',complete:true,selected:{frontTeeId:497961,backTeeId:back},back:[{id:497962},{id:999}]} }),selectTee:id=>{back=id;return true;},selectCourse:()=>true};
 const map={complete,session:{read:()=>null},holes:()=>Array.from({length:18},(_,i)=>i+1),selectHole:n=>(hole=n,true),clear(){},dispose(){},classification:'STRACKA_INTERNAL',courseName:course.name};
 const flow=createMemberCourseFlow({member:'member-1',currentMember:()=> 'member-1',verify:async()=>{},foreground:()=>true,provider:{id:'LOCAL',directory:()=>({courses:[course],note:''}),search:async()=>({courses:[course],note:''})},nearby:async()=>({latitude:0,longitude:0}),geometry:{selectionIdentity:()=>`member-course:${saved.publicId}`,readiness:async()=>({ready:true,ticket:'local-pair',reason:''}),receive:async()=>map,clear(){},dispose(){}}});
 try{assert.equal(await flow.resumeRound(saved),true);assert.equal(back,497962);assert.equal(hole,12);assert.equal(await flow.resumeRound({...saved,backTeeId:'unknown'}),false);}finally{flow.dispose();}
});
