import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const receiver = await readFile(new URL('../../watchos/SoulGolfDerivedWatchReceiver.swift', import.meta.url), 'utf8');
const connectivity = await readFile(new URL('../../watchos/SoulWalkWatchConnectivity.swift', import.meta.url), 'utf8');
const phoneBridge = await readFile(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift', import.meta.url), 'utf8');
const memberScreen = await readFile(new URL('../MemberScreen.tsx', import.meta.url), 'utf8');

test('licensed Watch course record and view are in-memory only', () => {
  assert.match(receiver, /private struct Record\s*\{/);
  assert.doesNotMatch(receiver, /private struct Record\s*:\s*Codable/);
  assert.doesNotMatch(receiver, /JSON(?:Encoder|Decoder)\(\)\.decode\(Record\.self/);
  assert.doesNotMatch(receiver, /JSONEncoder\(\)\.encode\(record\)/);
  assert.doesNotMatch(receiver, /func restore\(\)/);
  assert.doesNotMatch(receiver, /func loadRecord\(/);
  assert.doesNotMatch(receiver, /func persist\(/);
  assert.match(receiver, /private var currentRecord: Record\?/);
  assert.match(receiver, /try\? legacy\.remove\(id\)/, 'upgrade cleanup removes the old licensed record without reading it');
  assert.match(receiver, /SoulGolfWatchInstallation\.existingScope\(\)/, 'legacy cleanup must not create a new Watch identity');
  assert.doesNotMatch(receiver, /legacy\.(?:get|put)\(/);
});

test('signed identity, pairing, snapshot, schema and expiry validation remain mandatory', () => {
  assert.match(receiver, /SoulGolfDerivedWatchBootstrap\.evaluate\(/);
  assert.match(receiver, /SoulGolfDerivedHoleView\.decode\(viewData,context:authorized\.context,permission:authorized\.permission\)/);
  assert.match(receiver, /SoulGolfWatchInstallation\.consume\(pending\.sha\)/);
  assert.match(receiver, /Self\.sameIdentity\(old\.identity,authorized\.context\)/);
  assert.match(receiver, /func revalidate\(/);
  assert.match(receiver, /now<r\.identity\.cacheExpiresAt/);
});

test('course facts clear on actual background, expiry, round changes, account changes and logout', () => {
  assert.match(connectivity, /source == "scene-phase-background" \|\| source == "watchkit-did-enter-background"[\s\S]{0,180}clearLicensedCourseFacts\(reason:\.background\)/);
  assert.match(receiver, /identity\.roundId != round \|\| identity\.publicId != publicId \|\| identity\.selection\.value\.holeNumber != Int64\(hole\)/);
  assert.match(receiver, /clearLicensedCourseFacts\(reason:old\.identity\.member != authorized\.context\.memberScope \? \.accountChanged : \.roundChanged/);
  assert.match(receiver, /case \.expired: status=/);
  assert.match(phoneBridge, /soulgolf-derived-watch-course-clear-v1/);
  assert.match(phoneBridge, /errorHandler: \{ _ in[\s\S]{0,180}resolve\(false\)/, 'unreachable Watch cleanup must not fail member sign-out');
  assert.match(connectivity, /soulgolf-derived-watch-course-clear-v1/);
  assert.match(memberScreen, /watchCourseLifecycle\?\.clearDerivedWatchCourse\?\.\(\)/);
});

test('saved scores keep their separate encrypted continuity storage', async () => {
  const scoreTransport = await readFile(new URL('../../watchos/SoulWalkWatchConnectivity.swift', import.meta.url), 'utf8');
  assert.match(scoreTransport, /com\.soulanova\.golf\.watch\.score-only\.v1/);
  assert.match(scoreTransport, /com\.soulanova\.golf\.watch\.synthetic-scorecard\.v1/);
  assert.match(scoreTransport, /SoulGolfWatchVault\(directory:\s*base,\s*service:\s*"com\.soulanova\.golf\.watch\.score-only\.v1"\)/);
});
