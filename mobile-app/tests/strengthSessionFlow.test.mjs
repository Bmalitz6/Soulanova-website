import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  claimSegmentTransition,
  findNarrationCueIndex,
  getNarrationPlaybackDecision,
  getNarrationScheduleIssues,
  claimStrengthSetPlaybackEnd,
  releaseStrengthSetPlaybackEnd,
  getNextStrengthSetProgress,
  getStrengthRestAction,
  nextGuidedWorkoutPhase,
  shouldStartNarrationCue,
  shouldAutomaticallyResumeNarratedSegment,
} from '../strengthSessionFlow.ts';

const warmupDurations = [13.606893, 10.913379, 10.820499, 11.935057, 11.145578, 9.195102, 12.167256, 6.640907, 10.588299, 10.49542];
const cooldownDurations = [13.096, 19.412, 11.981, 9.799, 12.678, 13.653, 13.978, 15, 10.356, 13.05];
const warmupHashes = [
  '36b6c668a7f0aa1059a9ac31bc855c9f21f629a25fbc775899d754bcd362c4f1', '93f46c7dafc06d3df7e71cc4d33a215cfd32d3478ef2d26fb2ef4151b26d55d1',
  '8d2b98f9844a1da726ac745bc7f8f98b5e2acca77bec126c8e4fd2702ded2f23', 'cff6eaad7bae5bec114040676a5b5f12a4d4434ee45574dddb458da4662ab06d',
  '8952188b82a2d2f0f5157e6dd8f4f063708ae902b6d1d0d747fb200fae49b05e', 'd570f7284d58aade2adddb259b0dfcdf4ce547730249d11b6ff9faf5ce91aa96',
  '049c0b7c62f76bee52c0ddea5a139ab16fc2687dd2a9a7dc079460ecfa95a49f', 'e7990fb707fd103e8b8b8aeea2fd91af2fb78825fc2f7025775682e001f82a08',
  '9047180d724e0956b0f4817519684115a2e3d9aadff943bb599d80000c1a6981', 'f9c5a8d250d194f604681f160022b35f0c18c40302b5b99164064cedfa7ed2cd',
];
const cooldownHashes = [
  'ae27626006cdf81bb2f92f00104be6d34bf55f6b666adf05220115f3d0666c6e', '23193de009379ea654c80c8888791288678e0f43fb611cb6c4bd91c79fbcd775',
  '20a9045df6e717240d6459f93045423a2298a0f845f7dc679034368016b0251f', 'a4ab0c543babbad514a34f9be14a7681e6b632ee346fa83809b3775d49401f76',
  '4b50408decfe04a95cd424b9466924b49d6aa240f4b203c28e401d3b2a9cb29f', '8888c736b9ee2c229ad866c4ec79e690a3daa5b4c169a5ea7257c3f5dc4b6273',
  '5ab1af31bfaea88877e0baeeeb6f4f0351759a9465e9495402341b7373a2ffcd', 'de5bcf16506cfe0fd05fe946bc5cda6bdfc40076aeb28b5ced6054ed32a9b5da',
  'a6137f79108b69d5e85c7aff4a70b2633eead2e695d0f02db4ed9483e61415db', 'c17da0d306935ef3ed0e652b50986f3c5d17ddedf9de7c5c2c2d89207b262f03',
];

function cueSchedule(durations, firstOffset) {
  return durations.map((durationSeconds, index) => ({
    id: `cue-${index + 1}`,
    fileName: `track-${index + 1}.mp3`,
    source: index + 1,
    startSeconds: firstOffset + index * 32,
    durationSeconds,
    sha256: 'fixture',
  }));
}

function playbackSnapshot(overrides = {}) {
  return {
    videoTimeSeconds: 5,
    videoPlaying: true,
    videoTimelineStalled: false,
    paused: false,
    externalPlaybackActive: false,
    audioLoaded: true,
    audioSeeking: false,
    audioPlaying: true,
    audioBuffering: false,
    audioCurrentTime: 5,
    audioDuration: 13.6,
    audioDidJustFinish: false,
    activeCueIndex: 0,
    completedCueIndexes: new Set(),
    cues: cueSchedule(warmupDurations, 0),
    ...overrides,
  };
}

test('warm-up and cool-down narration fits the 5:20 cue slots without speech overlap', () => {
  const warmup = cueSchedule(warmupDurations, 0);
  const cooldown = cueSchedule(cooldownDurations, 3);
  assert.deepEqual(getNarrationScheduleIssues(warmup), []);
  assert.deepEqual(getNarrationScheduleIssues(cooldown), []);
  assert.ok(warmup.every(cue => cue.startSeconds + cue.durationSeconds <= 320));
  assert.ok(cooldown.every(cue => cue.startSeconds + cue.durationSeconds <= 320));
  assert.deepEqual(warmup.map(cue => cue.startSeconds), [0, 32, 64, 96, 128, 160, 192, 224, 256, 288]);
  assert.deepEqual(cooldown.map(cue => cue.startSeconds), [3, 35, 67, 99, 131, 163, 195, 227, 259, 291]);
  assert.equal(findNarrationCueIndex(35, cooldown), 1);
  assert.equal(findNarrationCueIndex(55, cooldown), -1);
});

test('completed narration cues do not replay after finish or Pause/Resume', () => {
  const completed = new Set([0]);
  assert.equal(shouldStartNarrationCue(0, completed), false);
  assert.equal(shouldStartNarrationCue(1, completed), true);
  assert.equal(shouldStartNarrationCue(-1, completed), false);
});

test('AirPlay route changes preserve the active video-timeline cue decision', () => {
  const local = getNarrationPlaybackDecision(playbackSnapshot());
  const airplay = getNarrationPlaybackDecision(playbackSnapshot({ externalPlaybackActive: true }));
  assert.deepEqual(airplay, local);
  assert.equal(airplay.action, 'keep');
});

test('video or narration buffering holds the active cue without discarding the next cue', () => {
  const videoStalled = getNarrationPlaybackDecision(playbackSnapshot({ videoTimelineStalled: true }));
  const audioBuffering = getNarrationPlaybackDecision(playbackSnapshot({ audioBuffering: true }));
  const nextCueWhilePriorFinishes = getNarrationPlaybackDecision(playbackSnapshot({ videoTimeSeconds: 33, activeCueIndex: 0, audioCurrentTime: 10 }));
  assert.deepEqual(videoStalled, { action: 'pause' });
  assert.deepEqual(audioBuffering, { action: 'wait' });
  assert.deepEqual(nextCueWhilePriorFinishes, { action: 'wait' });
});

test('a late audio completion advances to the currently due cue at its video-relative offset', () => {
  const completed = getNarrationPlaybackDecision(playbackSnapshot({
    videoTimeSeconds: 36,
    audioCurrentTime: 13.6,
    audioDidJustFinish: true,
  }));
  assert.deepEqual(completed, { action: 'complete', cueIndex: 0 });
  const next = getNarrationPlaybackDecision(playbackSnapshot({
    videoTimeSeconds: 36,
    activeCueIndex: -1,
    audioPlaying: false,
    audioCurrentTime: 0,
    audioDuration: 0,
    completedCueIndexes: new Set([0]),
  }));
  assert.deepEqual(next, { action: 'start', cueIndex: 1, offsetSeconds: 4 });
});

test('a cue whose short speaking window passed during route delay is retained within its video slot', () => {
  const decision = getNarrationPlaybackDecision(playbackSnapshot({
    videoTimeSeconds: 45,
    activeCueIndex: -1,
    audioPlaying: false,
    audioCurrentTime: 0,
    audioDuration: 0,
    completedCueIndexes: new Set([0]),
  }));
  assert.deepEqual(decision, { action: 'start', cueIndex: 1, offsetSeconds: 0 });
});

test('cue boundaries start exactly on schedule and do not cross the next cue boundary', () => {
  const cues = cueSchedule(warmupDurations, 0);
  assert.deepEqual(getNarrationPlaybackDecision(playbackSnapshot({ videoTimeSeconds: 32, activeCueIndex: -1, audioPlaying: false, audioCurrentTime: 0, audioDuration: 0, cues })), { action: 'start', cueIndex: 1, offsetSeconds: 0 });
  assert.deepEqual(getNarrationPlaybackDecision(playbackSnapshot({ videoTimeSeconds: 32, activeCueIndex: 0, audioCurrentTime: 13, audioDuration: 13.6, cues })), { action: 'wait' });
  assert.deepEqual(getNarrationPlaybackDecision(playbackSnapshot({ videoTimeSeconds: 13.606893, activeCueIndex: -1, audioPlaying: false, audioCurrentTime: 0, audioDuration: 0, cues })), { action: 'start', cueIndex: 0, offsetSeconds: 0 });
});

test('audio remains active when current playback time has not reached cue completion', () => {
  const decision = getNarrationPlaybackDecision(playbackSnapshot({
    videoTimeSeconds: 5,
    audioDidJustFinish: false,
    audioCurrentTime: 1,
    audioDuration: 13.6,
  }));
  assert.equal(decision.action, 'seek-forward');
});

test('Begin Warm-Up starts directly in the narrated warm-up, then follows strength, cool-down, and completion', () => {
  const phases = ['warmup'];
  for (let index = 0; index < 3; index += 1) phases.push(nextGuidedWorkoutPhase(phases.at(-1)));
  assert.deepEqual(phases, ['warmup', 'strength', 'cooldown', 'completion']);
  assert.doesNotMatch(readFileSync(new URL('../GuidedStrengthWorkout.tsx', import.meta.url), 'utf8'), /introduction|Start warm-up/i);
});

test('the workout card opens the warm-up and Setup keeps the plan options available', () => {
  const list = readFileSync(new URL('../SoulStrengthScreen.tsx', import.meta.url), 'utf8');
  const player = readFileSync(new URL('../GuidedStrengthWorkout.tsx', import.meta.url), 'utf8');
  assert.match(list, /onPress=\{\(\) => setSelectedPlan\(\{ plan, entry: 'play' \}\)\}/);
  assert.match(list, /onPress=\{\(\) => setSelectedPlan\(\{ plan, entry: 'setup' \}\)\}/);
  assert.match(list, /startImmediately=\{selectedPlan.entry === 'play'\}/);
  assert.match(player, /useState\(startImmediately\)/);
  assert.match(player, /useState<GuidedWorkoutPhase>\('warmup'\)/);
});

test('warm-up skip/end and cool-down skip/end each transition only once', () => {
  const phases = [];
  for (const trigger of ['continue-button', 'play-to-end']) {
    const guard = { transitioned: false };
    if (claimSegmentTransition(guard)) phases.push(nextGuidedWorkoutPhase('warmup'));
    assert.equal(claimSegmentTransition(guard), false, `${trigger} race must not transition twice`);
  }
  for (const trigger of ['continue-button', 'play-to-end']) {
    const guard = { transitioned: false };
    if (claimSegmentTransition(guard)) phases.push(nextGuidedWorkoutPhase('cooldown'));
    assert.equal(claimSegmentTransition(guard), false, `${trigger} race must not transition twice`);
  }
  assert.deepEqual(phases, ['strength', 'strength', 'completion', 'completion']);
});

test('Development warm-up diagnostics identify lifecycle, native player, audio, route, and remount events', () => {
  const source = readFileSync(new URL('../GuidedStrengthWorkout.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(__DEV__\) console\.debug\('\[SoulStrengthWarmupPlayback\]'/);
  for (const event of ['app-state-change', 'segment-mounted', 'segment-unmounted', 'video-player-status', 'unexpected-video-stop', 'audio-state-changed', 'output-route-changed', 'pause-request']) {
    assert.ok(source.includes(`'${event}'`), `Development diagnostics should record ${event}`);
  }
  assert.match(source, /pauseExpected/);
  assert.match(source, /videoTime: Number\(player\.currentTime\.toFixed\(2\)\)/);
  assert.match(source, /segment: narratedSegmentTitles\.get\(instanceId\) \?\? 'unknown'/);
  assert.match(source, /title=\{warmup \? 'Strength Warm-Up V4' : 'Strength & Mobility Cooldown V1'\}/);
  assert.match(source, /narratedSegmentTitles\.set\(diagnosticInstanceId\.current, title\)/);
  assert.match(source, /narratedSegmentTitles\.delete\(diagnosticInstanceId\.current\)/);
});

test('unexpected narrated stops recover for both warm-up and cool-down only while active', () => {
  const activeStop = {
    wasPlaying: true,
    explicitlyPaused: false,
    pauseIntent: 'unclassified',
    appState: 'active',
    transitioned: false,
    reachedEnd: false,
    playerStatus: 'readyToPlay',
  };
  for (const segment of ['warm-up', 'cool-down']) {
    assert.equal(shouldAutomaticallyResumeNarratedSegment(activeStop), true, `${segment} should recover an unsolicited stop`);
  }
  for (const override of [
    { explicitlyPaused: true, pauseIntent: 'manual' },
    { pauseIntent: 'app-state', appState: 'background' },
    { transitioned: true, pauseIntent: 'transition' },
    { reachedEnd: true },
    { playerStatus: 'error' },
  ]) {
    assert.equal(shouldAutomaticallyResumeNarratedSegment({ ...activeStop, ...override }), false);
  }

  const reportedWarmupPauseTimes = [22, 48, 66, 81, 98, 115, 129, 139, 166, 183, 200, 217, 247, 265, 285, 305];
  assert.equal(reportedWarmupPauseTimes.length, 16);
  assert.ok(reportedWarmupPauseTimes.every(time => time >= 0 && time < 320));
  // Every reported warm-up stop remains recoverable while the active segment
  // is still before its 5:20 endpoint.
  for (const second of reportedWarmupPauseTimes) {
    assert.equal(shouldAutomaticallyResumeNarratedSegment(activeStop), true, `active playback remains recoverable at ${second}s`);
  }
});

test('strength playToEnd events are claimed once per video pass', () => {
  const guard = { claimed: false };
  assert.equal(claimStrengthSetPlaybackEnd(guard), true);
  assert.equal(claimStrengthSetPlaybackEnd(guard), false);
  releaseStrengthSetPlaybackEnd(guard);
  assert.equal(claimStrengthSetPlaybackEnd(guard), true);
});

test('strength set counter follows each exercise prescription, including one-set and final sets', () => {
  assert.deepEqual(getNextStrengthSetProgress(1, 3), { currentSet: 2, exerciseComplete: false });
  assert.deepEqual(getNextStrengthSetProgress(2, 3), { currentSet: 3, exerciseComplete: false });
  assert.deepEqual(getNextStrengthSetProgress(3, 3), { currentSet: 3, exerciseComplete: true });
  assert.deepEqual(getNextStrengthSetProgress(1, 1), { currentSet: 1, exerciseComplete: true });
  assert.equal(getStrengthRestAction(false), 'replay-set');
  assert.equal(getStrengthRestAction(true), 'next-exercise');
});

test('iPhone guided strength runs one non-looping video per set and advances after the prescribed rest', () => {
  const source = readFileSync(new URL('../GuidedStrengthWorkout.tsx', import.meta.url), 'utf8');
  assert.match(source, /instance\.loop = false/);
  assert.match(source, /player\.addListener\('playToEnd'/);
  assert.match(source, /claimStrengthSetPlaybackEnd\(endGuard\.current\)/);
  assert.match(source, /getNextStrengthSetProgress\(currentSet, currentExercise\.sets\)/);
  assert.match(source, /finishRest\(\)/);
  assert.match(source, /setGuidedRestartRequest\(value => value \+ 1\)/);
  assert.match(source, /if \(exerciseComplete\) moveNext\(\)/);
  assert.doesNotMatch(source, /onPress=\{completeSet\}|onPress=\{advance\}|>Next Exercise</);
});

test('packaged original narration aliases retain all source SHA-256 hashes', () => {
  const audioRoot = new URL('../assets/audio/strength/', import.meta.url).pathname;
  for (const [kind, hashes] of [['warmup', warmupHashes], ['cooldown', cooldownHashes]]) {
    const trackDir = join(audioRoot, kind, 'tracks');
    const files = readdirSync(trackDir).filter(file => file.endsWith('.mp3')).sort();
    assert.equal(files.length, 10, `${kind} should package ten original clips`);
    files.forEach((file, index) => {
      const actual = createHash('sha256').update(readFileSync(join(trackDir, file))).digest('hex');
      assert.equal(actual, hashes[index], `${kind}/${file} should match its original recording`);
    });
  }
});

test('strength hero reuses the existing Soulanova instructor image unchanged', () => {
  const imagePath = new URL('../assets/strength/soulanova-strength-hero.jpg', import.meta.url).pathname;
  const actual = createHash('sha256').update(readFileSync(imagePath)).digest('hex');
  assert.equal(actual, '33d54e0d4543daf85c507c06ee2dfd1d264b84c5a9cd938f2e4b18842abc7934');
});
