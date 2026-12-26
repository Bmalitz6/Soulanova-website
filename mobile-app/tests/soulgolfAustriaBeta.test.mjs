import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';
import {contentOrigin, createAustriaBetaHandler} from '../../supabase/functions/soulgolf-austria-beta/handler.mjs';

const source = programVisualSource();
const {decodeAustriaListings, decodeAustriaScorecard} = source.load('soulgolf/memberCourses/austriaBeta.ts');
const {newLocalCourseRound} = source.load('soulgolf/fieldRound.ts');
const identity = {id: 'at:fixture-championship', name: 'Fixture Championship', city: 'Bad Tatzmannsdorf',
  region: 'Burgenland', postalCode: '7431', countryCode: 'AT', physicalHoles: 18, scorecardAvailable: true};
const nine = {...identity, id: 'at:fixture-nine', name: 'Fixture Nine', physicalHoles: 9};
const scorecard = {id: nine.id, provider: 'ClubScorecard', attribution: 'Club scorecard', sourceURL: 'https://example.com/scorecard',
  tees: [{name: 'Yellow', group: 'male', totalYards: 2700, courseRating: null, slopeRating: null,
    holes: Array.from({length: 9}, (_, index) => ({number: index + 1, yards: 300, par: 4, handicap: index * 2 + 1}))}]};
const fixture = {schemaVersion: 1, courses: [{identity, scorecard: null}, {identity: nine, scorecard}]};

test('Austria can be browsed by city, region and name with each layout retaining its identity', () => {
  const listing = {courses: fixture.courses.map(course => course.identity)};
  assert.equal(decodeAustriaListings(listing, {courseName: '', location: ''}).length, 2);
  assert.equal(decodeAustriaListings(listing, {courseName: '', location: 'Bad Tatzmannsdorf, Burgenland'}).length, 2);
  const [course] = decodeAustriaListings(listing, {courseName: 'Fixture Nine', location: '7431'});
  assert.equal(course.key, nine.id);
  assert.equal(course.course.holeCount, 9);
  assert.equal(decodeAustriaListings(listing, {courseName: '', location: 'Donnerskirchen'}).length, 0);
  const card = decodeAustriaScorecard({identity: nine, scorecard}, course);
  assert.equal(card.sourceURL, scorecard.sourceURL);
  const round = newLocalCourseRound('member', {courseId: course.key, courseName: course.name,
    teeName: card.tees[0].name, holes: card.tees[0].holes}, 9, 1);
  assert.equal(round.holesToPlay, 9);
  assert.equal(round.holes[8].strokeIndex, 17);
  assert.equal(decodeAustriaScorecard({identity, scorecard}, course), null);
  assert.equal(decodeAustriaScorecard({identity: nine, scorecard}, {...course, city: 'Stegersbach'}), null);
});

test('the Austria endpoint only reads the catalog for an entitled member and delivers one exact card', async () => {
  const memberId = '03d8da27-4220-4878-aa2e-6c3d08b538c4';
  let reads = 0;
  const handler = createAustriaBetaHandler({origin: contentOrigin, productionPublicKey: 'fixture-key',
    readCatalog: async () => { reads++; return fixture; },
    memberFetch: async (url, init) => url.endsWith('/user') ? Response.json({id: memberId, is_anonymous: false}) :
      Response.json({schemaVersion: 1, active: init.headers.authorization === 'Bearer payable', memberId,
        entitlementKey: 'soulanova_all_access', accessUntil: new Date(Date.now() + 60_000).toISOString()}),
  });
  const request = (body, authorization) => new Request(contentOrigin, {method: 'POST', body: JSON.stringify(body),
    headers: authorization ? {authorization} : undefined});
  assert.equal((await handler(request({action: 'list'}))).status, 401);
  assert.equal((await handler(request({action: 'list'}, 'Bearer unpaid'))).status, 403);
  assert.equal(reads, 0);
  const listing = await (await handler(request({action: 'list'}, 'Bearer payable'))).json();
  assert.deepEqual(listing.courses, [identity, nine]);
  assert.equal((await handler(request({action: 'scorecard', courseId: 'at:missing'}, 'Bearer payable'))).status, 404);
  const card = await handler(request({action: 'scorecard', courseId: nine.id}, 'Bearer payable'));
  assert.equal(card.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await card.json(), {identity: nine, scorecard});
});

const stagedCatalog = process.env.SOULGOLF_TEST_AUSTRIA_CATALOG;
test('all staged Austrian scorecards decode through their own directory listing', {skip: !stagedCatalog}, () => {
  const {courses} = JSON.parse(readFileSync(stagedCatalog, 'utf8'));
  const listings = decodeAustriaListings({courses: courses.map(course => course.identity)}, {courseName: '', location: ''});
  for (const row of courses) {
    const listing = listings.find(course => course.key === row.identity.id);
    assert.ok(listing);
    assert.equal(!!decodeAustriaScorecard(row, listing), row.identity.scorecardAvailable, row.identity.id);
  }
});
