import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Watch synthetic scorecard has navigable per-hole strokes and putts without persisting licensed facts',()=>{
 const source=fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 const card=source.slice(source.indexOf('struct GolfSyntheticScorecardV2WatchCard: View {'),source.indexOf('\nstruct GolfWatchDashboardContent: View {'));
 assert.match(card,/@State private var selectedHole: Int/);
 assert.match(card,/_selectedHole=State\(initialValue:progress\.selectedHole\)/);
 assert.match(card,/_strokes=State\(initialValue:progress\.strokes\)/);
 assert.match(card,/_putts=State\(initialValue:progress\.putts\)/);
 assert.match(card,/onProgressChange: \(GolfSyntheticScorecardProgress\) -> Void/);
 assert.match(card,/Button\("‹ Previous"\)/);
 assert.match(card,/Button \{ page = \.holeMap; if selectedHole == 18 && !finished \{ finished = true; publishProgress\(\) \} \}/);
 assert.match(card,/GolfWatchRoundMenu\(isPaused: \$isPaused, showingEndConfirmation: \$showingEndConfirmation/);
 assert.match(card,/GolfWatchEndRoundConfirmation\(showing: \$showingEndConfirmation\)/);
 assert.match(card,/endedOnWatch = true[\s\S]*?finished = true[\s\S]*?publishProgress\(\)/);
 assert.match(card,/scoreControl\("PENALTIES"/);
 assert.match(card,/relativeToPar/);
 assert.match(card,/Fictional scorecard value · not live GPS/);
 assert.match(card,/fictional scorecard/);
 assert.match(card,/scores kept on this Watch/);
 assert.match(card,/Live GPS unavailable/);
 assert.match(source,/Label\("End Round", systemImage: "flag\.checkered"\)/);
 assert.match(source,/Your saved scores stay on this Watch\. This does not delete scores or complete the account round; finish it on iPhone\./);
 assert.doesNotMatch(card,/SoulGolfRoundJournal|UserDefaults|applicationContext|transferUserInfo/);
});

test('authorized real Watch round retains score journaling and separate licensed V2 gate',()=>{
 const screen=fs.readFileSync(new URL('../../watchos/SoulGolfVerifiedRoundScreen.swift',import.meta.url),'utf8');
 const receiver=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 assert.match(screen,/SoulGolfRoundPages\(gps:gps,roundId:hole.roundId,roundAvailable:true/);
 assert.match(screen,/store.append\(event\)/);
 assert.match(receiver,/private func receiveLicensedScorecardV2/);
 assert.match(receiver,/SoulGolfLicensedScorecardWatchV2Enabled/);
 assert.match(receiver,/licensedScorecardV2 = value/);
});

test('signed real-course Watch card supports 18-hole navigation and encrypted offline scoring without inventing hole facts',()=>{
 const source=fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 const card=source.slice(source.indexOf('struct GolfLicensedScorecardV2WatchCard: View {'),source.indexOf('\nextension SoulWalkWorkout: HKLiveWorkoutBuilderDelegate'));
 assert.match(card,/ForEach\(1\.\.\.18/);
 assert.match(card,/\.tabViewStyle\(\.page/);
 assert.match(card,/Save & Next Hole/);
 assert.match(card,/18-HOLE SCORECARD/);
 assert.match(card,/enum Page: Int \{ case holeMap, distances, scorecard \}/);
 assert.match(card,/TabView\(selection: \$page\)/);
 assert.match(card,/SoulGolfRoundJournal/);
 assert.match(card,/store\.append\(event\)/);
 assert.match(card,/sendToPhone\(event\)/);
 assert.match(card,/transferUserInfo\(payload\)/);
 assert.match(card,/No authorized hole illustration is included in this packet/);
 assert.match(card,/Published scorecard distance · not live GPS/);
 assert.doesNotMatch(card,/licensedScorecardV2Enabled\s*=\s*true|SOULGOLF_LICENSED_SCORECARD_WATCH_V2_ENABLED=YES/);
});
