import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {programVisualSource} from './support/programVisualSource.mjs';

test('loading tee boxes shows elapsed time and keeps Start Round disabled',()=>{
 const preview=programVisualSource(390,844,undefined,{initialStates:{TeeBoxesLoading:{1:7}}});
 const {TeeBoxesLoading}=preview.load('soulgolf/satellite/TeeRoundControls.tsx');
 const walk=node=>Array.isArray(node)?node.flatMap(walk):node&&typeof node==='object'
  ?[node,...walk(node.props?.children)]:[];
 const nodes=walk(preview.expand({type:TeeBoxesLoading,props:{showStart:true}}));
 assert.ok(nodes.some(node=>node.type==='ActivityIndicator'));
 const copy=nodes.filter(node=>node.type==='Text').map(node=>node.props.children.join('')).join(' ');
 assert.match(copy,/Loading tee boxes…/);
 assert.match(copy,/7s elapsed/);
 assert.match(copy,/5–10 seconds/);
 assert.equal(nodes.find(node=>node.props?.accessibilityLabel==='Start Round').props.disabled,true);
});

test('fallback scorecards keep an explicit tee choice when returning to the hole list',()=>{
 const tees=[{name:'Gold',group:'female',holes:[{number:1,par:4,yards:341}]}];
 const render=(confirmedTeeName,onPlay)=>{
  const preview=programVisualSource(390,844,undefined,{initialStates:{FallbackScorecard:{0:{tees}}}});
  const {FallbackScorecard}=preview.load('soulgolf/satellite/FallbackScorecard.tsx');
  const collect=node=>Array.isArray(node)?node.flatMap(collect):node&&typeof node==='object'
   ?[node,...collect(node.props?.children)]:[];
  return collect(preview.expand({type:FallbackScorecard,props:{
   course:{key:'example',name:'Example Golf Course',city:'Example',state:'NY'},
   confirmedTeeName,onPlay,showHoleList:false,unavailable:'',
  }})).find(node=>node.props?.accessibilityLabel==='Start Round').props;
 };
 assert.equal(render(undefined,()=>{}).disabled,true);
 let played;
 const button=render('Gold · female',card=>{played=card;});
 assert.equal(button.disabled,false);
 button.onPress();
 assert.equal(played.teeName,'Gold · female');
 assert.deepEqual(played.holes,tees[0].holes);
});

test('Production course list offers and starts a verified alternative tee when the primary scorecard has no tees',()=>{
 const course={key:'example-park',name:'Example Park Golf Club',city:'Example',state:'NY',source:'course-api'};
 const card={courseId:'golfbert-preview-42',courseName:course.name,teeName:'Blue',
  holes:Array.from({length:18},(_,index)=>({number:index+1,par:4,yards:350}))};
 const makePreview=(primary)=>{
  const preview=programVisualSource(390,844,undefined,{
   env:{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:'https://dscbavbnlubfmfhudqwy.supabase.co'},
   initialStates:{
    FallbackScorecard:primary?{0:{tees:[{name:'White',group:'male',holes:card.holes}]}}:{4:'missing'},
    GolfbertCourseTees:{0:[{id:42,cards:[card]}]},
   },
  });
  const {CourseExperience}=preview.load('soulgolf/satellite/CourseExperience.tsx');
  const walk=node=>Array.isArray(node)?node.flatMap(walk):node&&typeof node==='object'
   ?[node,...walk(node.props?.children)]:[];
  const props={course,map:null,onBack(){},targetMemberScope:'member-1',currentMember:()=> 'member-1',memberSessionCurrent:()=>true};
  return ()=>walk(preview.expand({type:CourseExperience,props}));
 };
 const withPrimary=makePreview(true)();
 assert.ok(withPrimary.some(node=>node.props?.accessibilityLabel==='Choose a tee box'));
 assert.ok(!withPrimary.some(node=>node.props?.accessibilityLabel==='Choose Blue tee'));
 const withoutPrimary=makePreview(false);
 const choose=withoutPrimary().find(node=>node.props?.accessibilityLabel==='Choose Blue tee');
 assert.ok(choose);
 choose.props.onPress();
 const start=withoutPrimary().find(node=>node.props?.accessibilityLabel==='Start Round');
 assert.equal(start?.props.disabled,false);
 start.props.onPress();
 assert.ok(withoutPrimary().some(node=>node.type==='Text'&&node.props.children.join('').includes('Verifying your scorecards')));
});

test('selected verified tee can start from the course screen and opens Hole 1 map',()=>{
 const source=programVisualSource(390,844),{CourseExperience}=source.load('soulgolf/satellite/CourseExperience.tsx');
 let hole=7;
 const current={publicId:'2XS4FGGP',courseName:'Stony Ford Golf Course',courseId:3182,teeId:497961,holeNumber:1,
   holeNumbers:[1,2],courseChoices:[{id:3182,name:'Stony Ford Golf Course'}],teeChoices:[{id:497961,name:'White',rating:71.2,slope:128,cardDistance:6400}],
   selectedTee:{rating:71.2,slope:128,cardDistance:6400,declaredRows:18,associatedRows:18},targets:[],chains:[],displayUntil:Date.now()+60_000};
 const complete={read:()=>current,readHole:n=>n===1?current:null,subscribe:()=>()=>{},selectTee:id=>id===current.teeId,selectHole:n=>{hole=n;return n>=1&&n<=18;},diagnostic:()=>({associatedHoles:18,holesWithOutlines:18})};
 const map={complete,session:{read:()=>null,subscribe:()=>()=>{}},holes:()=>[1,2],selectHole:n=>complete.selectHole(n),fieldRoundOptions:()=>[{publicId:'2XS4FGGP',courseId:3182,courseName:'Stony Ford Golf Course',teeId:497961,teeName:'White',pars:Array(18).fill(4)}],classification:'STRACKA_INTERNAL',courseName:current.courseName,clear(){},dispose(){}};
 const props={course:{key:'stony',name:current.courseName,city:'Campbell Hall',state:'NY',source:'course-api'},map,onBack(){},targetMemberScope:'member-1',currentMember:()=> 'member-1',memberSessionCurrent:()=>true,
   startPhoneRound:async()=>({ok:true,revision:1}),initialPanel:'list'};
 const render=()=>source.expand({type:CourseExperience,props});
 let tree=render(),walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'?[n,...walk(n.props?.children)]:[];
 const before=walk(tree).find(n=>n.props?.testID==='start-round-from-course');
 assert.equal(before.props.disabled,true,'provider defaults do not confirm a tee box');
 const rowsBefore=walk(tree).filter(n=>n.props?.testID?.startsWith('hole-row-')).map(n=>n.props.testID);
 walk(tree).find(n=>n.props?.accessibilityLabel==='Choose a tee box').props.onPress();
 tree=render();
 const openNodes=walk(tree);
 assert.ok(openNodes.some(n=>n.type==='Modal'&&n.props.visible&&n.props.transparent&&
  walk(n).some(child=>child.props?.testID==='unified-tee-selector')));
 assert.deepEqual(openNodes.filter(n=>n.props?.testID?.startsWith('hole-row-')).map(n=>n.props.testID),rowsBefore);
 walk(tree).find(n=>n.props?.accessibilityLabel==='Select tee White').props.onPress();
 tree=render();
 const start=walk(tree).find(n=>n.props?.testID==='start-round-from-course');
 assert.equal(start.props.disabled,false,'choosing a verified tee unlocks Start Round');
 assert.ok(walk(tree).some(n=>n.props?.accessibilityLabel==='Choose tee, current tee White'&&!n.props.accessibilityState.expanded));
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
 const start=screen.slice(screen.indexOf('const result=await startOrResumePhoneCourseRound('),screen.indexOf('const handledStartRoundRequest='));
 assert.ok(start.indexOf('registerPhoneCourseRoundForWatch(')<start.indexOf('onPhoneRoundSaved?.(activeRound,number)'), 'round is registered before its identity is published');
 assert.ok(start.indexOf('onPhoneRoundSaved?.(activeRound,number)')<start.indexOf('onStartRoundWatchDelivery?.()'), 'the coordinator receives the newly published identity');
 const resume=screen.slice(screen.indexOf('if(openShot&&!sourceTeeConfirmed&&existing'),screen.indexOf('const result=await startOrResumePhoneCourseRound('));
 assert.ok(resume.indexOf('await persistCurrentMemberPhoneRoundPosition(')<resume.indexOf('onPhoneRoundSaved?.(saved,number)'));
 assert.ok(resume.indexOf('onPhoneRoundSaved?.(saved,number)')<resume.indexOf('onStartRoundWatchDelivery?.()'));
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
 assert.match(experience,/onStartRound=\{\(\)=>\{if\(sourceTeeConfirmed&&map\?\.selectHole\(1\)\)\{setStartRoundRequest/);
 assert.match(experience,/startRoundRequest=\{panel==='hole'\?startRoundRequest:0\}/);
});


test('active-hole score fields render directly under the map with no Enter Score mode',()=>{
 const source=fs.readFileSync(path.resolve('soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');
 assert.doesNotMatch(source,/scoreEntry|setScoreEntry|Enter Score/);
 const map=source.indexOf('testID="hole-map-row"');
 const rail=source.indexOf('<HoleMapActions actions={holeActions}/>',map);
 const scoring=source.indexOf('testID="hole-score-card"');
 assert.ok(map>=0&&rail>map&&scoring>rail,'score controls follow the map and action rail');
 assert.ok(scoring-rail<250,'score controls are immediately below the map row');
 assert.equal((source.match(/testID="save-hole-score-next"/g)||[]).length,1);
 assert.match(source,/Save & Next Hole/);
});
