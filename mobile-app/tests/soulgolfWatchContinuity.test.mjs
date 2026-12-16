import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const receiver=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
const view=fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
const model=fs.readFileSync(new URL('../../watchos/WorkoutTimeline.swift',import.meta.url),'utf8');
const vault=fs.readFileSync(new URL('../native/SoulGolfWatchVault.swift',import.meta.url),'utf8');
const method=(source,name,next)=>source.slice(source.indexOf(name),source.indexOf(next,source.indexOf(name)+name.length));

test('Watch continuity storage is a dedicated encrypted fictional-fixture record with recipient identity and original expiry',()=>{
 assert.match(receiver,/private struct SyntheticContinuityRecord: Codable/);
 assert.match(receiver,/service: "com\.soulanova\.golf\.watch\.synthetic-scorecard\.v1"/);
 assert.match(receiver,/snapshots: \[GolfScorecardV2Snapshot\]/);
 assert.match(receiver,/phoneScope, watchScope, pairingBinding/);
 assert.match(receiver,/record\.expiresAt > now/);
 assert.match(receiver,/progressToRestore\.isValid\(for: rows/);
 assert.match(receiver,/restoreSyntheticScorecard\(\)/);
 assert.match(receiver,/clearScorecardV2\(_ status: String, preserveSyntheticProgress: Bool = false\)[\s\S]*?vault\.remove\(syntheticScorecardVaultID\)/);
 assert.match(vault,/kSecAttrAccessibleWhenUnlockedThisDeviceOnly/);
 assert.match(vault,/isExcludedFromBackup=true/);
 assert.match(model,/row\.courseId == "fixture-course-soulanova-18"/);
 assert.match(model,/row\.messageId\.hasPrefix\("fixture-"\)/);
});

test('synthetic scoring edits are restored into the existing 18-hole view and persisted through the receiver',()=>{
 assert.match(view,/progress: golf\.syntheticScorecardProgress, onProgressChange:/);
 assert.match(view,/onChange\(of: progress\)/);
 assert.match(view,/func publishProgress\(/);
 assert.match(receiver,/func updateSyntheticScorecardProgress\(_ progress: GolfSyntheticScorecardProgress\)/);
 assert.match(receiver,/persistSyntheticScorecard\(\)/);
});

test('synthetic permission expiry removes course snapshots but keeps encrypted member-entered scores',()=>{
 assert.match(model,/func isValidScoreOnly\(\)/);
 assert.match(model,/struct GolfSyntheticScoreProgressRecord: Equatable, Codable/);
 assert.match(model,/static func roundID\(for messageID: String\)/);
 assert.match(model,/roundID: String[\s\S]*?memberID: String[\s\S]*?phoneScope: String[\s\S]*?watchScope: String[\s\S]*?pairingBinding: String[\s\S]*?progress: GolfSyntheticScorecardProgress/);
 const progressRecord=method(receiver,'private func persistSyntheticScoreOnlyProgress','private func restoreSyntheticScoreOnlyProgress');
 assert.match(progressRecord,/syntheticScoreProgressVaultID/);
 assert.match(progressRecord,/record\.isValid\(owner: member, watch: watch, pairing: pairing, now: now\)/);
 assert.doesNotMatch(progressRecord,/snapshots|courseName|par|scorecardDistance|permissionExpiresAt/);
 const restore=method(receiver,'private func restoreSyntheticScorecard','func updateSyntheticScorecardProgress');
 assert.ok(restore.indexOf('restoreSyntheticScoreOnlyProgress') < restore.indexOf('guard let bytes = stored'));
 assert.match(restore,/record\.expiresAt > now/);
 assert.match(restore,/persistSyntheticScoreOnlyProgress/);
 assert.match(restore,/vault\.remove\(syntheticScorecardVaultID\)/);
 assert.match(restore,/progressToRestore\.isValid\(for: rows, now: now/);
 assert.match(receiver,/Synthetic permission expired; course details were cleared and scores were kept\.", preserveSyntheticProgress: true/);
 assert.match(receiver,/self\.clearScorecardV2\("Synthetic permission expired; course details were cleared and scores were kept\.", preserveSyntheticProgress: true\)/);
 assert.match(receiver,/private let syntheticScoreProgressVaultID/);
 assert.match(receiver,/scoreOnlyRecord\.updatedAt >= \(record\.progressUpdatedAt \?\? 0\)/);
 assert.match(receiver,/syntheticScorecardRoundForDisplay:[\s\S]*?min\(\$0\.permissionExpiresAt, \$0\.sourceExpiresAt\) > now/);
 assert.match(receiver,/syntheticScorecardForDisplay:[\s\S]*?clearScorecardV2\("Synthetic permission expired/);
});

test('score-only round resumes after Watch process restart without extending course permission',()=>{
 const restore=method(receiver,'private func restoreSyntheticScoreOnlyProgress','private func restoreSyntheticScorecard');
 assert.match(restore,/record\.isValid\(owner: owner, watch: watch, pairing: pairing, now: now\)/);
 assert.match(restore,/syntheticScorecardProgress = record\.progress/);
 assert.match(restore,/syntheticScoreOnlyAvailable = true/);
 assert.doesNotMatch(restore,/applicationState/);
 const scoreOnlyUI=method(view,'struct GolfSyntheticScoreOnlyWatchCard','struct GolfWatchDashboardContent');
 assert.match(view,/else if golf\.syntheticScoreOnlyAvailable/);
 assert.match(scoreOnlyUI,/Course details expired · scores kept on this Watch/);
 assert.match(view,/scores kept on this Watch/);
 assert.doesNotMatch(scoreOnlyUI,/courseName|yardage|scorecardDistance|\.par/);
 assert.match(scoreOnlyUI,/strokes: strokes, putts: putts, penalties: penalties/);
 assert.match(receiver,/progressRecord\.roundID != incomingRoundID/);
 assert.match(receiver,/A new synthetic round started; prior round scores were kept separate/);
 assert.match(model,/updatedAt <= now \+ 60_000/);
 assert.doesNotMatch(model.slice(model.indexOf('struct GolfSyntheticScoreProgressRecord'),model.indexOf('/// Display-only projection')),/expiresAt|permission/);
});

test('ordinary Watch inactivity and iPhone app backgrounding do not clear local synthetic round progress',()=>{
 const lifecycle=method(receiver,'func updateAppForeground(_ active: Bool','private func refreshConnectivityDiagnostics');
 assert.match(lifecycle,/guard active, WCSession\.isSupported\(\) else \{ return \}/);
 assert.doesNotMatch(lifecycle,/clearScorecardV2|syntheticScoreProgressVaultID/);
 const reachability=method(receiver,'func sessionReachabilityDidChange','func session\(_ session: WCSession, activationDidCompleteWith');
 assert.match(reachability,/GolfScorecardV2PairingBinding\.changed/);
 assert.match(reachability,/clearScorecardV2\("Watch pairing changed/);
 assert.doesNotMatch(reachability,/if !session\.isReachable \{[^}]*clearScorecardV2/);
 const scene=method(view,'\.onChange(of: scenePhase)','private func diagnosticTime');
 assert.match(scene,/phase == \.background/);
 assert.doesNotMatch(scene,/clearScorecardV2/);
});

test('licensed V3 receiver remains volatile and does not write course facts to synthetic continuity vault',()=>{
 const v3=method(receiver,'private func receiveDirectCacheWatchV3','/// Dedicated signed V2 receiver');
 assert.match(v3,/licensedScorecardV2=value/);
 assert.match(v3,/licensedScorecardV2Expiry=Task/);
 assert.doesNotMatch(v3,/syntheticVault|persistSyntheticScorecard|SoulGolfWatchVault/);
 assert.match(v3,/Task\.sleep\([^\n]*validUntil/);
 assert.match(v3,/guard !Task\.isCancelled,let self,self\.licensedScorecardV2\?\.digest==value\.digest else\{return\}/);
 assert.match(v3,/self\.clearLicensedScorecardV2\(/);
 const clear=method(receiver,'private func clearLicensedScorecardV2','private func clearMemberCourseV2');
 assert.match(clear,/licensedScorecardV2 = nil/);
 const phoneAuthorization=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 assert.match(phoneAuthorization,/guard UIApplication\.shared\.applicationState == \.active/);
 assert.match(phoneAuthorization,/SoulGolfReachableWatchTransport\.send\(/);
 const transport=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const reachable=transport.match(/enum SoulGolfReachableWatchTransport\s*\{[\s\S]*?\n\}/)?.[0]??'';
 assert.match(reachable,/session\.activationState\s*==\s*\.activated/);
 assert.match(reachable,/session\.isReachable/,'licensed delivery requires a reachable Watch at the shared transport boundary');
 const syntheticSender=fs.readFileSync(new URL('../soulgolf/watchScorecardV2Native.tsx',import.meta.url),'utf8');
 assert.match(syntheticSender,/expiresAt: Math\.min\(input\.sourceExpiresAt, now \+ 120_000\)/);
});
