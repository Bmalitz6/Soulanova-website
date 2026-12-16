import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';

const source=programVisualSource();
const input=()=>source.load('soulgolf/scoreInput.ts');
const model=()=>source.load('soulgolf/fieldRound.ts');
const storageApi=()=>source.load('soulgolf/phoneRoundStorage.ts');

test('numeric score drafts retain partial text, normalize only at save, and reject invalid values without NaN',()=>{
 const {sanitizeScoreDraft,parseScoreDraft,parseHoleScoreDraft}=input();
 for(const value of ['9','10','12','15']){
  let draft='';for(const character of value)draft=sanitizeScoreDraft(draft+character);
  assert.equal(draft,value);
  const parsed=parseScoreDraft(draft,1,30,true);assert.deepEqual(parsed,{ok:true,value:Number(value)});
 }
 assert.equal(sanitizeScoreDraft(''), '');assert.equal(parseScoreDraft('',1,30,true).ok,false);
 assert.equal(sanitizeScoreDraft('1x5'), '15');assert.equal(parseScoreDraft('0',1,30,true).ok,false);
 assert.equal(parseScoreDraft('31',1,30,true).ok,false);assert.equal(parseScoreDraft('99',0,10,false).ok,false);
 assert.deepEqual(parseHoleScoreDraft({strokes:'12',putts:'2',penalties:'1',bunkerShots:'0'}),{ok:true,strokes:12,putts:2,penalties:1,bunkerShots:0});
 assert.deepEqual(parseHoleScoreDraft({strokes:'15',putts:'',penalties:'',bunkerShots:''}),{ok:true,strokes:15,putts:null,penalties:0,bunkerShots:0});
 assert.deepEqual(parseHoleScoreDraft({strokes:'10',putts:'12',penalties:'0'}),{ok:false,field:'putts'});
 const incomplete=parseHoleScoreDraft({strokes:'',putts:'',penalties:'',bunkerShots:''});assert.deepEqual(incomplete,{ok:false,field:'strokes'});assert.equal('value' in incomplete,false);
});

test('10, 12, and 15 strokes save into encrypted round storage and restore after a screen/app restart',async()=>{
 const memberId='member-score-input',currentMember=()=>memberId,sessionCurrent=()=>true;
 const records=new Map();let rounds=[];
 const storage={
  async readPhoneFieldRounds({memberScope}){return{schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds:structuredClone(rounds)};},
  async writePhoneFieldRounds({memberScope,nextRounds,rounds:written}){rounds=structuredClone(written);return{saved:true,memberScope,roundCount:rounds.length};},
  async readPhoneRoundEvents({roundId}){return{roundId,events:structuredClone(records.get(roundId)??[])};},
 };
 const {newManualFieldRound,replaceFieldHole,upsertFieldRound}=model();
 const {writeAndVerifyPhoneFieldRounds,readMemberPhoneRounds,saveManualHoleBeforeAdvance}=storageApi();
 const {sanitizeScoreDraft,parseHoleScoreDraft}=input();
 for(const [index,strokesText] of ['10','12','15'].entries()){
  const round=newManualFieldRound(memberId,18,`2026-11-24T1${index}:00:00.000Z`,`multi${index}`);
  const base=upsertFieldRound(rounds,round,memberId);
  let strokes='';for(const char of strokesText)strokes=sanitizeScoreDraft(strokes+char);
  let putts='';for(const char of '2')putts=sanitizeScoreDraft(putts+char);
  const parsed=parseHoleScoreDraft({strokes,putts,penalties:'0',bunkerShots:'0'});assert.equal(parsed.ok,true);
  const scored=replaceFieldHole(round,0,{strokes:parsed.strokes,putts:parsed.putts,penalties:parsed.penalties,bunkerShots:parsed.bunkerShots});
  let nextIndex=-1;
  const saved=await saveManualHoleBeforeAdvance(scored,0,[],async updated=>{
   const verified=await writeAndVerifyPhoneFieldRounds(storage,memberId,upsertFieldRound(base,updated,memberId),()=>currentMember()===memberId&&sessionCurrent());
   nextIndex=1;return verified.some(value=>value.id===round.id);
  });
  assert.equal(saved.nextIndex,nextIndex);
  const relaunched=await readMemberPhoneRounds(storage,{memberId,currentMember,sessionCurrent});
  assert.equal(relaunched.find(item=>item.id===round.id).holes[0].strokes,Number(strokesText));
  assert.equal(relaunched.find(item=>item.id===round.id).holes[0].putts,2);
 }
});

test('both scoring screens keep numeric fields textual while typing and never write intermediate values',()=>{
 const phone=fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'),'utf8');
 const hole=fs.readFileSync(path.resolve('soulgolf/satellite/SatelliteCourseScreen.tsx'),'utf8');
 assert.match(phone,/scoreInputs\.strokes/);assert.match(phone,/strokes:sanitizeScoreDraft\(v\)/);
 assert.match(phone,/putts:sanitizeScoreDraft\(v\)/);assert.match(phone,/penalties:sanitizeScoreDraft\(v\)/);
 assert.match(phone,/parseHoleScoreDraft\(input\)/);assert.doesNotMatch(phone,/onChange=\{v=>update\(\{strokes:v===''\?null:Number\(v\)/);
 assert.match(hole,/maxLength=\{2\}/);assert.match(hole,/sanitizeScoreDraft\(value\)/);assert.match(hole,/parseScoreDraft\(draft\.strokes,1,30,true\)/);
 assert.doesNotMatch(hole,/putts=scoreDraft\.scope===scoreScope&&\/\^\\d\{1,2\}\$\/\.test\(scoreDraft\.putts\)\?Number\(scoreDraft\.putts\):NaN/);
});

test('hole imagery keeps scoring and navigation available while loading or unavailable',()=>{
 const visual=programVisualSource(390,844,undefined,{fontScale:2});
 const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const calls=[];
 const props={courseId:'golfbert-preview-1234',courseName:'Example Club',hole:4,par:4,yards:350,
  teeName:'White',fitAvailableHeight:true,onRetryImagery:()=>calls.push('retry'),
  holeActions:[
   {label:'Previous hole',glyph:'‹',onPress:()=>calls.push('previous')},
   {label:'Score',glyph:'Score',onPress:()=>calls.push('score')},
   {label:'Next hole',glyph:'›',onPress:()=>calls.push('next')},
  ]};
 const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'?[node,...all(node.props?.children)]:[];
 for(const paidPreview of [undefined,{},{retryable:true}]){
  const nodes=all(visual.expand({type:ScorecardHoleAerial,props:{...props,paidPreview}}));
  const actions=nodes.filter(node=>node.type==='Pressable');
  for(const label of ['Previous hole','Score','Next hole']){
   const action=actions.find(node=>node.props.accessibilityLabel===label);
   assert.ok(action,label+' remains available');
   action.props.onPress();
  }
  const retry=actions.find(action=>all(action).some(node=>node.props?.children?.includes('Retry map')));
  if(paidPreview?.retryable)retry.props.onPress();
  else assert.equal(retry,undefined);
 }
 assert.deepEqual(calls,['previous','score','next','previous','score','next','previous','score','next','retry']);
});
