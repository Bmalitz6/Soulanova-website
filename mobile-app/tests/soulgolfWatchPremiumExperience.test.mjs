import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const view = fs.readFileSync(new URL('../../watchos/SoulWalkWatchView.swift', import.meta.url), 'utf8');
const connectivity = fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift', import.meta.url), 'utf8');
const model = fs.readFileSync(new URL('../../watchos/WorkoutTimeline.swift', import.meta.url), 'utf8');
const section = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from) + from.length));

test('licensed Watch UI has horizontally paged Hole Map, Distances and Scorecard screens', () => {
  const card = section(view, 'struct GolfLicensedScorecardV2WatchCard: View {', 'private enum GolfWatchPremiumPalette');
  assert.match(card, /enum Page: Int \{ case holeMap, distances, scorecard \}/);
  assert.match(card, /TabView\(selection: \$page\)/);
  assert.match(card, /\.tabViewStyle\(\.page\(indexDisplayMode: \.automatic\)\)/);
  assert.match(card, /HOLE MAP/); assert.match(card, /DISTANCES/); assert.match(card, /SCORECARD/);
  assert.match(card, /No authorized hole illustration is included in this packet/);
  assert.match(card, /Published scorecard distance · not live GPS/);
  assert.match(card, /Live GPS unavailable/);
  assert.match(card, /No live location or target distances were supplied/);
});

test('hole navigation, accessible scoring controls, save journal and totals remain connected', () => {
  const card = section(view, 'struct GolfLicensedScorecardV2WatchCard: View {', 'private enum GolfWatchPremiumPalette');
  assert.match(card, /Button \{ saveAndAdvance\(selectedHole\) \}/);
  assert.match(card, /minWidth: 44, minHeight: 44/); assert.match(card, /minHeight: 46/);
  assert.match(card, /\.disabled\(draft\.strokes < 1 \|\| publicId == nil\)/);
  assert.match(card, /try store\.append\(event\)/); assert.match(card, /sendToPhone\(event\)/);
  assert.match(card, /scoresByHole\.values\.reduce/); assert.match(card, /Return to Hole/);
  assert.match(card, /selectHole\(number\); page = \.holeMap/); assert.match(card, /onSelectedHole\(value\)/);
});

test('expired licensed and synthetic score-only rounds use three swipe pages and preserve hole selection', () => {
  for (const name of ['GolfLicensedScoreOnlyWatchCard', 'GolfSyntheticScoreOnlyWatchCard']) {
    const card = section(view, `struct ${name}: View {`, name === 'GolfLicensedScoreOnlyWatchCard'
      ? '/// Full 18-hole preview assembled only from the existing synthetic fixture messages.'
      : 'struct GolfWatchDashboardContent: View {');
    assert.match(card, /enum Page: Int \{ case holeMap, distances, scorecard \}/);
    assert.match(card, /TabView\(selection: \$page\)/);
    assert.match(card, /\.tabViewStyle\(\.page\(indexDisplayMode: \.automatic\)\)/);
    assert.match(card, /holeMapPage|expiredMapPage/);
    assert.match(card, /distancesPage|expiredDistancesPage/);
    assert.match(card, /scorecardPage/);
    assert.match(card, /@State private var selectedHole/);
    assert.match(card, /@State private var page/);
    assert.match(card, /holeNavigation/);
    assert.match(card, /ForEach\(1\.\.\.18/);
  }
});

test('Watch round menu pauses locally, confirms ending, and keeps saved scores with truthful account status', () => {
  assert.match(view, /actionButton\(isPaused \? "Resume Round" : "Pause Round"/);
  assert.match(view, /actionButton\("End Round", symbol: "flag\.checkered"/);
  assert.match(view, /actionButton\("Exit SoulGolf", symbol: "xmark\.circle"/);
  assert.match(view, /confirmationDialog\("End this Watch round\?"/);
  assert.match(view, /This does not delete scores or complete the account round; finish it on iPhone/);
  assert.match(view, /Watch round ended\. Scores remain saved; finish the account round on iPhone/);
  assert.match(view, /scoreEntry\.disabled\(isPaused \|\| endedOnWatch\)/);
});

test('round actions use a full-width readable sheet instead of a cramped trailing column', () => {
  const menu = section(view, 'private struct GolfWatchRoundMenu: View {', 'private struct GolfWatchEndRoundConfirmation: ViewModifier');
  const sheet = section(view, 'private struct GolfWatchRoundControlsSheet: View {', 'private struct GolfWatchEndRoundConfirmation: ViewModifier');
  assert.match(menu, /\.sheet\(isPresented: \$expanded/);
  assert.match(menu, /onDismiss:[\s\S]*?showingEndConfirmation = true/);
  assert.doesNotMatch(menu, /VStack\(alignment: \.trailing/);
  assert.match(sheet, /ScrollView\s*\{/);
  assert.match(sheet, /\.presentationDetents\(\[\.large\]\)/);
  assert.match(sheet, /\.frame\(maxWidth: \.infinity, minHeight: 56/);
  assert.match(sheet, /\.controlSize\(\.large\)/);
  assert.match(sheet, /\.fixedSize\(horizontal: false, vertical: true\)/);
  assert.match(sheet, /accessibilityLabel\(title\)/);
  for (const label of ['Pause Round', 'Resume Round', 'End Round', 'Exit SoulGolf']) assert.ok(view.includes(label));
});

test('expired licensed course facts fall back to encrypted score-only identity and the existing score journal', () => {
  assert.match(model, /struct GolfLicensedScoreOnlyIdentity: Equatable, Codable/);
  const identity = section(model, 'struct GolfLicensedScoreOnlyIdentity: Equatable, Codable', '/// Display-only projection');
  for (const field of ['memberScope: String', 'phoneInstallationScope: String', 'watchInstallationScope: String', 'pairingBindingSHA256: String', 'roundId: String', 'pairGeneration: Int64', 'selectedHole: Int']) assert.ok(identity.includes(field));
  assert.doesNotMatch(identity, /courseName|courseId|teeName|yardage|scorecardDistance|geometry|expiresAt|permission/);
  assert.match(connectivity, /licensedScoreIdentityVaultID/);
  assert.match(connectivity, /service: "com\.soulanova\.golf\.watch\.score-only\.v1"/);
  assert.match(connectivity, /restoreLicensedScoreOnlyIdentity\(\)/);
  assert.match(connectivity, /retainLicensedRoundIdentity\(value\)/);
  assert.match(connectivity, /func selectLicensedScoreOnlyHole\(_ hole: Int\)/);
  assert.match(connectivity, /prior\.pairGeneration != snapshot\.pairGeneration/);
  assert.match(view, /else if golf\.licensedScoreOnlyAvailable, let identity = golf\.licensedScoreOnlyIdentity/);
  const recovery = section(view, 'struct GolfLicensedScoreOnlyWatchCard: View {', 'extension SoulWalkWorkout: HKLiveWorkoutBuilderDelegate {');
  assert.match(recovery, /Course details expired\. Your saved round and scores remain on this Watch/);
  assert.match(recovery, /Refresh course access on iPhone to view authorized details/);
  assert.match(recovery, /try store\.append\(event\)/); assert.match(recovery, /SoulGolfRoundJournal\(directory: root/);
  assert.doesNotMatch(recovery, /courseName|yardage|scorecardDistance|\bpar\b|geometry/);
});

test('licensed score-only identity is invalidated on paired identity changes while course packets stay volatile', () => {
  assert.match(connectivity, /priorLicensedScoreIdentityPairing[\s\S]*?clearLicensedScoreOnlyIdentity\(\)/);
  assert.match(connectivity, /GolfScorecardV2PairingBinding\.changed[\s\S]*?clearLicensedScoreOnlyIdentity\(\)/);
  assert.match(connectivity, /licensedScorecardV2Expiry[\s\S]*?clearLicensedScorecardV2\("Signed round authorization expired; temporary course details cleared\."\)/);
  assert.match(connectivity, /private func clearLicensedScorecardV2\(_ status: String\)[\s\S]*?licensedScorecardV2 = nil/);
  const v3 = section(connectivity, 'private func receiveDirectCacheWatchV3', '/// Dedicated signed V2 receiver');
  assert.doesNotMatch(v3, /licensedScoreIdentityVaultID|licensedScoreVault\(\)\.put|JSONEncoder\(\)\.encode\(value\)/);
});
