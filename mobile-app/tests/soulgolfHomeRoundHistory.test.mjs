import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';
import {nodes} from './support/golfMountedHost.mjs';

test('Home displays authenticated account history results and no session-only placeholder',()=>{
 const source=programVisualSource(),{SoulGolfClubhouse}=source.load('soulgolf/SoulGolfClubhouse.tsx');
 const tree=source.expand({type:SoulGolfClubhouse,props:{enabled:true,onChoose(){},roundHistorySummary:'3 completed rounds · 127 strokes recorded'}});
 assert.ok(nodes(tree).some(node=>node.props?.testID==='dashboard-round-history-summary'&&node.props.children?.[0]==='3 completed rounds · 127 strokes recorded'));
 const dashboard=fs.readFileSync('soulgolf/restored/Dashboard.tsx','utf8'),clubhouse=fs.readFileSync('soulgolf/SoulGolfClubhouse.tsx','utf8'),host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');
 assert.match(dashboard,/roundHistorySummary\?\?/);assert.doesNotMatch(dashboard,/Round summaries stay in this session/);assert.match(clubhouse,/roundHistorySummary=\{roundHistorySummary\}/);
 assert.match(host,/const result=await loadPhoneRoundHistory\(\)/);assert.match(host,/result\.value\.statistics\.completedRounds/);assert.match(host,/homeHistory\?\.memberId===memberId&&currentMemberId\(\)===memberId/);
});
