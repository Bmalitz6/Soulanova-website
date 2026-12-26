import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';

const source = programVisualSource();
const {decodeGolfCoreScorecard, golfCoreScorecardSchema} = source.load('soulgolf/satellite/golfCoreScorecard.ts');
const {newLocalCourseRound} = source.load('soulgolf/fieldRound.ts');
const identity = {publicCourseId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', courseId: 'fixture-nine', physicalHoles: 9};
const payload = {
  schema: golfCoreScorecardSchema, provider: 'GolfCore', id: identity.publicCourseId,
  courseId: identity.courseId, physicalHoles: 9, sourceURL: 'https://www.golfcore.org/courses/fixture-nine',
  tees: [{name: 'White', group: 'male', totalYards: 3150, courseRating: 35, slopeRating: 100,
    holes: Array.from({length: 9}, (_, index) => ({number: index + 1, yards: 350, par: 4, handicap: index + 1}))}],
};

test('GolfCore tee facts are bound to the exact published layout and retain their credit in a saved round', () => {
  const card = decodeGolfCoreScorecard(payload, identity);
  assert.equal(card.attribution, 'GolfCore');
  const round = newLocalCourseRound('fixture-member', {
    courseId: 'course:' + card.id, courseName: 'Fixture Nine', provider: card.provider,
    golfCoreSourceURL: card.sourceURL, teeName: 'White', holes: card.tees[0].holes,
  }, 9, 4);
  assert.equal(round.teeId, 'golfcore');
  assert.equal(round.golfCoreSourceURL, payload.sourceURL);
  assert.equal(round.holes[3].strokeIndex, 4);
  assert.equal(round.currentHole, 4);
  assert.equal(decodeGolfCoreScorecard(payload, {...identity, courseId: 'wrong-layout'}), null);
  assert.equal(decodeGolfCoreScorecard({...payload, sourceURL: 'https://www.golfcore.org.example.com/courses/wrong'}, identity), null);
  assert.equal(decodeGolfCoreScorecard({...payload, tees: [{...payload.tees[0], totalYards: 3200}]}, identity), null);
});

const privateShards = process.env.SOULGOLF_TEST_GOLFCORE_SHARDS;
test('the iPhone can decode every exported beta scorecard', {skip: !privateShards}, () => {
  const ids = new Set();
  for (const name of readdirSync(privateShards).filter(name => /^[a-f0-9]\.json$/.test(name))) {
    const cards = JSON.parse(readFileSync(join(privateShards, name), 'utf8'));
    for (const [id, card] of Object.entries(cards)) {
      assert.ok(!ids.has(id));
      assert.ok(decodeGolfCoreScorecard(card, {publicCourseId: id, courseId: card.courseId, physicalHoles: card.physicalHoles}));
      ids.add(id);
    }
  }
  assert.equal(ids.size, Number(process.env.SOULGOLF_TEST_GOLFCORE_COUNT));
});
