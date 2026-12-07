import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {programVisualSource} from './support/programVisualSource.mjs';

test('selected verified tee can start from the course screen and opens Hole 1 map',()=>{
 const source=programVisualSource(390,844),{CourseExperience}=source.load('soulgolf/satellite/CourseExperience.tsx');
 let hole=7;
 const current={publicId:'2XS4FGGP',courseName:'Stony Ford Golf Course',courseId:3182,teeId:497961,holeNumber:1,
   holeNumbers:[1,2],courseChoices:[{id:3182,name:'Stony Ford Golf Course'}],teeChoices:[{id:497961,name:'White',rating:71.2,slope:128,cardDistance:6400}],
   selectedTee:{rating:71.2,slope:128,cardDistance:6400,declaredRows:18,associatedRows:18},targets:[],chains:[],displayUntil:Date.now()+60_000};
 const complete={read:()=>current,readHole:n=>n===1?current:null,subscribe:()=>()=>{},selectHole:n=>{hole=n;return n>=1&&n<=18;},diagnostic:()=>({associatedHoles:18,holesWithOutlines:18})};
 const map={complete,session:{read:()=>null,subscribe:()=>()=>{}},holes:()=>[1,2],selectHole:n=>complete.selectHole(n),fieldRoundOptions:()=>[{publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4)}],classification:'STRACKA_INTERNAL',courseName:current.courseName,clear(){},dispose(){}};
 const props={course:{key:'stony',name:current.courseName,city:'Campbell Hall',state:'NY',source:'course-api'},map,onBack(){},targetMemberScope:'member-1',currentMember:()=> 'member-1',memberSessionCurrent:()=>true,
   startPhoneRound:async()=>({ok:true,revision:1}),initialPanel:'list'};
 const render=()=>source.expand({type:CourseExperience,props});
 let tree=render(),walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'?[n,...walk(n.props?.children)]:[];
 const start=walk(tree).find(n=>n.props?.testID==='start-round-from-course');
 assert.ok(start,'prominent round action is available for the selected tee');
 const ids=walk(tree).map(n=>n.props?.testID).filter(Boolean);
 assert.ok(ids.indexOf('unified-tee-selector')<ids.indexOf('start-round-from-course'),'Start Round follows tee selection');
 assert.ok(ids.indexOf('start-round-from-course')<ids.indexOf('selected-tee-facts'),'Start Round is directly beneath tee selection');
 start.props.onPress();
 assert.equal(hole,1,'start action selects the active first hole');
 tree=render();
 assert.ok(walk(tree).some(n=>n.props?.testID==='soulgolf-satellite-course'),'course action exits the course list and opens the GPS hole view');
 assert.ok(walk(tree).some(n=>n.props?.testID==='hole-map-row'),'the selected course opens its normal GPS hole-map presentation');
});

test('course-list start action uses the same tee and round-registration path as the hole-map start control',()=>{
 const raw=fs.readFileSync('soulgolf/satellite/SatelliteCourseScreen.tsx','utf8');
 assert.match(raw,/startRoundRequest/);
 assert.match(raw,/void startCourseRound\(\)\.finally\(\(\)=>onStartRoundRequestHandled/);
 assert.match(raw,/startOrResumePhoneCourseRound\(phoneRoundsStorage/);
 assert.match(raw,/registerPhoneCourseRoundForWatch\(phoneRoundsStorage/);
 assert.match(raw,/setGpsLive\(true\)/,'successful round initialization starts the existing live GPS reader');
});

test('Start Round explicitly resumes V2 Watch delivery after publishing the active round identity',()=>{
 const screen=fs.readFileSync('soulgolf/satellite/SatelliteCourseScreen.tsx','utf8');
 const experience=fs.readFileSync('soulgolf/satellite/CourseExperience.tsx','utf8');
 const courses=fs.readFileSync('soulgolf/memberCourses/MemberCoursesScreen.tsx','utf8');
 const host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');
 const start=screen.slice(screen.indexOf('const startCourseRound='),screen.indexOf('const handledStartRoundRequest='));
 assert.ok(start.indexOf('registerPhoneCourseRoundForWatch(')<start.indexOf('onPhoneRoundSaved?.(activeRound,number)'), 'round is registered before its identity is published');
 assert.ok(start.indexOf('onPhoneRoundSaved?.(activeRound,number)')<start.indexOf('onStartRoundWatchDelivery?.()'), 'the coordinator receives the newly published identity');
 assert.match(screen,/onStartRoundWatchDelivery\?:\(context\?:WatchCourseMapContext\)=>void/);
 assert.match(experience,/onStartRoundWatchDelivery=\{onStartRoundWatchDelivery\}/);
 assert.match(courses,/onStartRoundWatchDelivery=\{onStartRoundWatchDelivery\}/);
 assert.equal((host.match(/onStartRoundWatchDelivery=\{resumeWatchRoundDelivery\}/g)??[]).length,2,'all normal course entry points use the shared V2 resume action');
 assert.match(host,/const resumed=watchRoundRetry\.resume\(selected\.intent\)/,'an unchanged intent restarts bounded preparation instead of being deduplicated');
});


test('hole preview keeps Start Round visible when individual GPS imagery is unavailable',()=>{
 const source=programVisualSource(390,844),{SatelliteCourseScreen}=source.load('soulgolf/satellite/SatelliteCourseScreen.tsx');
 const current={publicId:'2XS4FGGP',courseName:'Stony Ford Golf Course',courseId:3182,teeId:497961,holeNumber:1,holeNumbers:[1],courseChoices:[{id:3182,name:'Stony Ford Golf Course'}],teeChoices:[{id:497961,name:'White',rating:71.2,slope:128,cardDistance:6400}],selectedTee:{rating:71.2,slope:128,cardDistance:6400,declaredRows:18,associatedRows:18},targets:[],chains:[],displayUntil:Date.now()+60_000};
 const complete={read:()=>current,readHole:n=>n===1?current:null,subscribe:()=>()=>{},selectHole:n=>n===1,diagnostic:()=>({associatedHoles:18,holesWithOutlines:0,quarantined:0})};
 const map={complete,session:{read:()=>null,subscribe:()=>()=>{}},holes:()=>[1],selectHole:n=>complete.selectHole(n),fieldRoundOptions:()=>[{publicId:'2XS4FGGP',courseId:3182,courseName:current.courseName,teeId:497961,teeName:'White',pars:Array(18).fill(4)}],classification:'STRACKA_INTERNAL',courseName:current.courseName,clear(){},dispose(){}};
 const tree=source.expand({type:SatelliteCourseScreen,props:{course:{key:'stony',name:current.courseName,city:'Campbell Hall',state:'NY',source:'course-api'},map,onBack(){},targetMemberScope:'member-1',currentMember:()=> 'member-1',memberSessionCurrent:()=>true,initialMode:'hole',initialHoleNumber:1}});
 const walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'?[n,...walk(n.props?.children)]:[];
 const nodes=walk(tree),start=nodes.find(n=>n.props?.testID==='start-resume-course-round');
 assert.ok(start,'round CTA remains visible on the hole preview without camera geometry');
 assert.match(start.props.accessibilityLabel,/Stony Ford Golf Course White round/);
 assert.ok(nodes.some(n=>n.props?.testID==='hole-map-mode-controls'),'preview still provides the standard map controls');
});

test('dashboard New Round enters the same course-selection flow used by course-list Start Round',()=>{
 const raw=fs.readFileSync('soulgolf/SoulGolfClubhouse.tsx','utf8');
 assert.match(raw,/onNewRound=\{\(\)=>choose\('courses'\)\}/);
 const experience=fs.readFileSync('soulgolf/satellite/CourseExperience.tsx','utf8');
 assert.match(experience,/onStartRound=\{\(\)=>\{if\(map\?\.selectHole\(1\)\)\{setStartRoundRequest/);
 assert.match(experience,/startRoundRequest=\{panel==='hole'\?startRoundRequest:0\}/);
});


test('active-hole score fields render directly under the map with no Enter Score mode',()=>{
 const source=fs.readFileSync(path.resolve('soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');
 assert.doesNotMatch(source,/scoreEntry|setScoreEntry|Enter Score/);
 const map=source.indexOf('<View testID="hole-map-row"');const scoring=source.indexOf('<View testID="hole-score-card"');
 assert.ok(map>=0&&scoring>map,'score controls follow the rendered map');
 assert.ok(scoring-source.indexOf('</View></View>',map)<800,'score controls are immediately below the map row');
 assert.equal((source.match(/testID="save-hole-score-next"/g)||[]).length,1);
 assert.match(source,/Save & Next Hole/);
});
