import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';
import {nodes} from './support/golfMountedHost.mjs';

test('Home Active Round Resume sends the persisted round ID to the restoration callback, never course selection',()=>{
 const source=programVisualSource(),{SoulGolfClubhouse}=source.load('soulgolf/SoulGolfClubhouse.tsx');
 const destinations=[],resumed=[];
 const component=SoulGolfClubhouse({enabled:true,onChoose:section=>destinations.push(section),onResumeRound:id=>resumed.push(id),activeRound:{courseName:'Stony Ford Golf Course',hole:1,par:4,source:'Stony Ford field round',roundId:'round-2XS4FGGP-existing'}});
 const tree=source.expand(component),button=nodes(tree).find(node=>node.props?.accessibilityLabel==='Resume Round');
 assert.ok(button,'the Home Active Round card exposes its normal Resume Round action');
 button.props.onPress();
 assert.deepEqual(resumed,['round-2XS4FGGP-existing']);
 assert.deepEqual(destinations,[],'resuming an identified saved round does not navigate to Courses or require reselection');
});

test('Home Resume routes the ID into the same encrypted PhoneFieldScoring restoration used by every Rounds entry point',()=>{
 const host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');
 const overview=fs.readFileSync('soulgolf/SoulGolfRoundOverview.tsx','utf8');
 const phone=fs.readFileSync('soulgolf/PhoneFieldScoring.tsx','utf8');
 assert.match(host,/const requestSavedPhoneRoundResume=useCallback\(\(roundId:string\)=>\{[\s\S]*?setRequestedResumeRoundId\(roundId\);[\s\S]*?runtime\.nav\.open\('rounds'\)/);
 assert.match(host,/Clubhouse: props => <SoulGolfClubhouse \{\.\.\.props\} activeRound=\{summary\} roundHistorySummary=/);
 assert.match(host,/onResumeRound=\{requestSavedPhoneRoundResume\}/);
 assert.match(host,/RoundOverview: statistics => <SoulGolfRoundOverview[\s\S]*?requestedResumeRoundId=\{requestedResumeRoundId\}[\s\S]*?onResumeRequestHandled=\{consumeSavedPhoneRoundResume\}/);
 assert.match(overview,/phoneScoring\|\|\(!statistics&&!!requestedResumeRoundId\)/);
 assert.match(overview,/initialRoundId=\{requestedResumeRoundId\?\?selectedRoundId\?\?undefined\}/);
 assert.match(overview,/if\(requestedResumeRoundId\)onResumeRequestHandled\?\.\(requestedResumeRoundId\)/);
 assert.match(overview,/title="Resume Phone Scorecard" onPress=\{\(\)=>restoreRound\(activeLocal\.id\)\}/);
 assert.match(overview,/title="Resume this round in Phone Scorecard" onPress=\{\(\)=>restoreRound\(selected\.id\)\}/);
 assert.match(overview,/title="Resume Course Round" onPress=\{\(\)=>restoreRound\(activeRound\.roundId!\)\}/);
 assert.match(overview,/initialRoundId=\{requestedResumeRoundId\?\?selectedRoundId\?\?undefined\}/);
 const resume=phone.slice(phone.indexOf('const resume=useCallback'),phone.indexOf('\n useEffect(()=>{if(!ready||!initialRoundId',phone.indexOf('const resume=useCallback')));
 assert.ok(resume.indexOf('onResumeRequested?.(r)')<resume.indexOf('recovered=await readJournal(r)'), 'profile renewal starts before encrypted score journal restoration');
 assert.ok(resume.indexOf('setActiveRound(recovered)')<resume.indexOf('onResumeRound?.()'), 'Watch preparation follows restored round publication');
 assert.match(resume,/fieldRoundCurrentHole\(recovered\)/,'Resume uses the saved position before the unplayed-hole fallback');
});

test('Home resume without a saved phone round does not advertise a course-selection detour as Resume',()=>{
 const clubhouse=fs.readFileSync('soulgolf/SoulGolfClubhouse.tsx','utf8'),overview=fs.readFileSync('soulgolf/SoulGolfRoundOverview.tsx','utf8');
 assert.match(clubhouse,/else choose\('rounds'\)/);
 assert.match(overview,/Practice preview\. Start a saved round to resume your scorecard here\./);
 assert.doesNotMatch(overview,/Resume Course Round" onPress=\{onResume/);
});
