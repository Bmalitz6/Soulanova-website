import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';
const walk=tree=>Array.isArray(tree)?tree.flatMap(walk):tree&&typeof tree==='object'?[tree,...walk(tree.props?.children)]:[];
const copy=nodes=>nodes.filter(node=>node.type==='Text').map(node=>node.props.children.join('')).join(' ');
const button=(nodes,label)=>nodes.find(node=>node.type==='Pressable'&&copy(walk(node))===label);

test('V2 score labels and 30-stroke/10-putt bounds retain the verified golf model',()=>{
 const visual=programVisualSource();const {golfScoreLabel,parsePuttFeet,parseHoleScoreDraft}=visual.load('soulgolf/scoreInput.ts');
 const {quickRoundScoringEnabled}=visual.load('soulgolf/QuickRoundScoring.tsx');
 assert.equal(quickRoundScoringEnabled('production','false'),false);
 assert.equal(quickRoundScoringEnabled('production','true'),true);
 assert.equal(golfScoreLabel(1,5),'Ace');assert.equal(golfScoreLabel(2,4),'Eagle');assert.equal(golfScoreLabel(3,4),'Birdie');assert.equal(golfScoreLabel(4,4),'Par');assert.equal(golfScoreLabel(5,4),'Bogey');assert.equal(golfScoreLabel(4,null),'');assert.equal(golfScoreLabel(30,4),'+26');
 assert.deepEqual(parsePuttFeet('0, 12.5'),[0,12.5]);assert.equal(parsePuttFeet('3, 400'),null);
 assert.equal(parseHoleScoreDraft({strokes:'30',putts:'10',penalties:'0'}).ok,true);
});

test('compact score entry keeps unusually high and previously saved scores editable',async()=>{
 const visual=programVisualSource(320,730);
 const {QuickHoleEntry}=visual.load('soulgolf/QuickRoundScoring.tsx');
 const round={courseName:'Fixture',teeName:'White'};
 const hole={number:2,par:3,yards:145,strokes:11,putts:7,penalties:0,bunkerShots:0,teeClubId:'',fairway:'na'};
 const saves=[];
 const props={round,hole,busy:false,status:'',error:'',onSave:async patch=>{saves.push(patch);return true;},
  onBack(){},onViewCard(){},onDirtyChange(){}};
 const render=()=>walk(visual.expand({type:QuickHoleEntry,props}));
 const input=(nodes,label)=>nodes.find(node=>node.type==='TextInput'&&node.props.accessibilityLabel===label);
 let nodes=render();
 assert.equal(input(nodes,'Other number of strokes').props.value,'11');
 assert.equal(input(nodes,'Other number of putts').props.value,'7');
 assert.ok(!nodes.some(node=>node.props?.accessibilityLabel==='Fairway Hit'));
 input(nodes,'Other number of strokes').props.onChangeText('30');
 nodes=render();
 input(nodes,'Other number of putts').props.onChangeText('10');
 await button(render(),'Save score').props.onPress();
 assert.equal(saves[0].strokes,30);
 assert.equal(saves[0].putts,10);
});

test('9 and 18-hole V2 scorecards allow an explicit final completion following durable score save',async()=>{
 for(const count of [9,18]){
  const memberId='quick-test-member';let savedRounds=[];
  const storage={async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(savedRounds)};},async writePhoneFieldRounds({memberScope,rounds}){savedRounds=structuredClone(rounds);return{saved:true,memberScope,roundCount:rounds.length};}};
  const visual=programVisualSource(390,844,undefined,{effects:true,timers:{setInterval:()=>0,setTimeout:()=>0},env:{EXPO_PUBLIC_SOULANOVA_CHANNEL:'v2-external-testflight'},nativeOverrides:{NativeModules:{SoulWalkWatchConnectivityModule:storage},Keyboard:{dismiss(){}}}});
  const {newManualFieldRound,replaceFieldHole}=visual.load('soulgolf/fieldRound.ts');
  let round=newManualFieldRound(memberId,count,'2026-12-20T11:00:00Z','quick');
  for(let index=0;index<count-1;index++)round=replaceFieldHole(round,index,{strokes:4,putts:2});
  round={...round,currentHole:count};savedRounds=[round];
  const {PhoneFieldScoring}=visual.load('soulgolf/PhoneFieldScoring.tsx');
  const props={memberId,currentMember:()=>memberId,memberSessionCurrent:()=>true,group:null,onExit(){},initialRoundId:round.id};
  const settle=async()=>{let nodes;for(let tick=0;tick<12;tick++){nodes=walk(visual.expand({type:PhoneFieldScoring,props}));visual.flushEffects();await new Promise(resolve=>setImmediate(resolve));}return nodes;};
  let nodes=await settle();assert.ok(button(nodes,'Save score'));
  nodes.find(node=>node.props?.accessibilityLabel==='4 strokes').props.onPress();
  nodes=await settle();nodes.find(node=>node.props?.accessibilityLabel==='2 putts').props.onPress();
  nodes=await settle();button(nodes,'Save score').props.onPress();
  nodes=await settle();assert.equal(savedRounds[0].holes[count-1].strokes,4);assert.equal(savedRounds[0].completedAt,null);
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel===`Hole ${count}, Score 4`));assert.equal(nodes.some(node=>node.props?.accessibilityRole==='tab'),count===18);
  assert.ok(button(nodes,'Complete round'));button(nodes,'Complete round').props.onPress();
  nodes=await settle();assert.ok(savedRounds[0].completedAt);assert.ok(button(nodes,'Done'));
 }
});

test('score grid retains all recorded values and front/back nine on enlarged text',()=>{
 for(const [width,fontScale] of [[320,1],[390,2],[430,1.5]]){
  const visual=programVisualSource(width,844,undefined,{fontScale});
  const {newFieldRound,replaceFieldHole}=visual.load('soulgolf/fieldRound.ts');
  let round=newFieldRound({id:'phone:1800000000000:test',memberId:'m',courseId:'fixture',courseName:'Sample',teeId:'white',teeName:'White',pars:Array(18).fill(4)});
  round=replaceFieldHole(round,15,{strokes:4,putts:2,fairway:'hit'});
  const {RoundScoreGrid}=visual.load('soulgolf/QuickRoundScoring.tsx');
  const nodes=walk(visual.expand({type:RoundScoreGrid,props:{round,highlight:16,onSelectHole(){}}}));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 16, Score 4'));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 16, Putts 2'));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 16, GIR ✓'));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 18, Score —'));
 }
});
