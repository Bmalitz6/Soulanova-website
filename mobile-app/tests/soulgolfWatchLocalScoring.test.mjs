import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Watch synthetic scorecard has navigable per-hole strokes and putts without persisting licensed facts',()=>{
 const source=fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 const card=source.slice(source.indexOf('struct GolfSyntheticScorecardV2WatchCard: View {'),source.indexOf('\nstruct GolfWatchDashboardContent: View {'));
 assert.match(card,/@State private var selectedHole = 1/);
 assert.match(card,/@State private var strokes: \[Int: Int\] = \[:\]/);
 assert.match(card,/@State private var putts: \[Int: Int\] = \[:\]/);
 assert.match(card,/Button\("‹ Previous"\)/);
 assert.match(card,/Button\(selectedHole == 18 \? \(finished \? "Round Complete" : "Finish"\) : "Next ›"\)/);
 assert.match(card,/scoreControl\("PENALTIES"/);
 assert.match(card,/relativeToPar/);
 assert.match(card,/Scorecard reference · not live GPS/);
 assert.match(card,/fictional scorecard/);
 assert.match(card,/this watch session only/);
 assert.match(card,/Club guidance unavailable/);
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
