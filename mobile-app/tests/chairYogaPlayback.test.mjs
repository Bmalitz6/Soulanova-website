import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { programVisualSource } from './support/programVisualSource.mjs';
import { CHAIR_YOGA_PROGRAMS, CHAIR_YOGA_CATALOG, CHAIR_YOGA_NARRATION, chairYogaLoopCount, chairYogaMovement, chairYogaTransitionTarget, selectChairYogaNarration, resolveChairYogaPreviewAccess, chairYogaMediaUri } from './support/chairYogaRuntime.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chairYogaScreen = readFileSync(resolve(app, 'ChairYogaScreen.tsx'), 'utf8');

test('approved Chair Yoga matrix has 36 workouts, 12 per level and 12 movements per workout', () => {
  assert.deepEqual(CHAIR_YOGA_PROGRAMS.levels.map(level => [level.id, level.workouts.length]), [['beginner', 12], ['intermediate', 12], ['advanced', 12]]);
  for (const level of CHAIR_YOGA_PROGRAMS.levels) for (const workout of level.workouts) assert.equal(workout.movementIds.length, 12, workout.id);
  assert.equal(CHAIR_YOGA_CATALOG.movements.length, 36);
  assert.deepEqual(['beginner', 'intermediate', 'advanced'].map(chairYogaLoopCount), [2, 3, 4]);
  assert.equal(CHAIR_YOGA_PROGRAMS.playback.transitionDurationSeconds, 5);
  assert.equal(chairYogaTransitionTarget(10, 12), 11);
  assert.equal(chairYogaTransitionTarget(11, 12), null);
});

test('Chair Yoga selection uses fixed authenticated thumbnails and compact full-title cards at every level',()=>{
  assert.match(chairYogaScreen,/CHAIR_YOGA_PROGRAMS\.levels\.map/);
  assert.match(chairYogaScreen,/level\.workouts\.map/);
  assert.match(chairYogaScreen,/function WorkoutCardArtwork/);
  assert.match(chairYogaScreen,/chairYogaImageUri\(firstMovement,mediaBaseUrl\)/);
  assert.match(chairYogaScreen,/source=\{\{uri,headers\}\}/);
  assert.match(chairYogaScreen,/workoutArtwork: \{ width: 76, height: 76/);
  assert.match(chairYogaScreen,/36 guided workouts/);
  assert.match(chairYogaScreen,/\{level.workouts.length\} guided workouts/);
  assert.doesNotMatch(chairYogaScreen,/12 approved workouts|Videos coming soon/);
  assert.match(chairYogaScreen,/VideoOutputControls player=\{player\}/);
  assert.match(chairYogaScreen,/<ProgramPlaybackControls/);
  assert.match(chairYogaScreen,/enterFullscreen/);
  assert.match(chairYogaScreen,/<PlaybackProgress current=\{currentMovement.name\}/);
});

test('Chair Yoga shows one workout heading above its video and the shared player controls',()=>{
  const level=CHAIR_YOGA_PROGRAMS.levels[0],workout=level.workouts[0];
  const source=programVisualSource(390,844,undefined,{
    initialStates:{ChairYogaScreen:{0:'playing',2:level,3:workout}},
  });
  const flatten=node=>Array.isArray(node)?node.flatMap(flatten):
    node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
  const tree=flatten(source.render('ChairYogaScreen.tsx',{memberId:'test-member',initialWorkoutId:workout.id,onBack(){}}));
  const headings=tree.filter(node=>node.props?.accessibilityRole==='header');
  assert.equal(headings.length,1);
  assert.ok(headings[0].props.children.includes(workout.title));
  const video=tree.findIndex(node=>node.props?.testID==='chair-yoga-video-player');
  const progress=tree.findIndex(node=>node.props?.accessibilityRole==='progressbar');
  const play=tree.findIndex(node=>node.props?.accessibilityLabel==='Pause workout');
  const airplay=tree.findIndex(node=>node.type==='VideoAirPlayButton');
  assert.ok(tree.indexOf(headings[0])<video&&video<progress&&progress<play&&play<airplay);
  assert.ok(tree.some(node=>node.props?.accessibilityLabel==='Back to Workouts'));
  assert.equal(tree[video].props.style.aspectRatio,16/9);
});

test('all included Chair Yoga runtime media hashes still match the checkpoint manifest', () => {
  const manifest = JSON.parse(readFileSync(resolve(app, 'assets/chair-yoga/source/mobile-checkpoint-asset-manifest.json'), 'utf8'));
  assert.equal(manifest.sourceCommit, '7ae0f9822376acbcf1f6d0cb0f445ab4389410f1');
  assert.equal(manifest.upstreamAssetCount, 220);
  assert.equal(manifest.assets.length, 216);
  assert.equal(manifest.omittedReviewOnlyAssets.length, 4);
  for (const item of manifest.omittedReviewOnlyAssets) assert.equal(existsSync(resolve(app, item.path)), false, item.path);
  for (const item of manifest.assets) {
    const actual = createHash('sha256').update(readFileSync(resolve(app, item.path))).digest('hex');
    assert.equal(actual, item.sha256, item.path);
  }
});

test('media mapping only exposes catalog-backed assets and rejects traversal', () => {
  const movement = CHAIR_YOGA_CATALOG.movements[0];
  assert.ok(chairYogaMovement(movement.id));
  assert.match(chairYogaMediaUri(movement.videoUrl, 'http://127.0.0.1:8093'), /^http:\/\/127\.0\.0\.1:8093\/videos\//);
  assert.equal(chairYogaMediaUri('/app/videos/chair-yoga/../private.mp4', 'http://127.0.0.1:8093'), null);
});

test('Development preview requires explicit flags, private media origin, and a sufficiently strong token', () => {
  const base = { isDevelopment: true, mobilePreviewEnabled: true, ownerAudioPreviewEnabled: true, mediaBaseUrl: 'http://192.168.1.22:8093', mediaToken: 'a'.repeat(64) };
  assert.equal(resolveChairYogaPreviewAccess(base).canOpen, true);
  assert.equal(resolveChairYogaPreviewAccess({ ...base, isDevelopment: false }).canOpen, false);
  assert.equal(resolveChairYogaPreviewAccess({ ...base, mediaBaseUrl: 'https://media.example.com' }).canOpen, false);
  assert.equal(resolveChairYogaPreviewAccess({ ...base, mediaToken: 'short' }).canOpen, false);
  assert.equal(resolveChairYogaPreviewAccess({ ...base, mobilePreviewEnabled: false }).canOpen, false);
});

test('individual owner-approved narration plays by default while pending audio requires local owner preview', () => {
  const trackEntries = CHAIR_YOGA_NARRATION.drafts.flatMap(draft => Object.entries(draft.loopScripts ?? {}).map(([pass, track]) => ({ draft, pass, track })));
  const approved = trackEntries.find(item => item.track.audioStatus === 'owner-approved');
  const pending = trackEntries.find(item => item.track.audioStatus === 'generated_pending_owner_review');
  assert.ok(approved && pending);
  assert.equal(selectChairYogaNarration(approved.draft.movementId, Number(approved.pass), 'http://127.0.0.1:8093', false).status, 'approved');
  assert.equal(selectChairYogaNarration(pending.draft.movementId, Number(pending.pass), 'http://127.0.0.1:8093', false).status, 'not-approved');
  const preview = selectChairYogaNarration(pending.draft.movementId, Number(pending.pass), 'http://127.0.0.1:8093', true);
  assert.equal(preview.status, 'pending-review-preview');
  assert.match(preview.uri, /^http:\/\/127\.0\.0\.1:8093\/narration\/production\//);
  pending.track.audioSha256 = 'unverified';
  assert.equal(selectChairYogaNarration(pending.draft.movementId, Number(pending.pass), 'http://127.0.0.1:8093', true).status, 'not-approved');
});
