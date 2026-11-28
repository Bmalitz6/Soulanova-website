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
 assert.match(receiver,/record\.progress\.isValid\(for: rows/);
 assert.match(receiver,/restoreSyntheticScorecard\(\)/);
 assert.match(receiver,/clearScorecardV2\(_ status: String\)[\s\S]*?vault\.remove\(syntheticScorecardVaultID\)/);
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

test('licensed V3 receiver remains volatile and does not write course facts to synthetic continuity vault',()=>{
 const v3=method(receiver,'private func receiveDirectCacheWatchV3','/// Dedicated signed V2 receiver');
 assert.match(v3,/licensedScorecardV2=value/);
 assert.match(v3,/licensedScorecardV2Expiry=Task/);
 assert.doesNotMatch(v3,/syntheticVault|persistSyntheticScorecard|SoulGolfWatchVault/);
 assert.match(receiver,/self\.clearLicensedScorecardV2\("Authorized Stony Ford scorecard expired/);
});
