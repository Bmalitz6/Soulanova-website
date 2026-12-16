import assert from 'node:assert/strict';
import { test } from 'node:test';
import { programVisualSource } from './support/programVisualSource.mjs';

const project = 'https://dscbavbnlubfmfhudqwy.supabase.co';
const memberId = 'test-member';
const tee = { latitude: 37.45, longitude: -120.18 };
const green = { latitude: 37.45, longitude: -120.176 };
const shapes = [{ kind: 'Green', points: [
  green, { ...green, latitude: 37.4501 }, { ...green, longitude: -120.1761 },
] }];
const walk = tree => Array.isArray(tree) ? tree.flatMap(walk)
  : tree && typeof tree === 'object' ? [tree, ...walk(tree.props?.children)] : [];
const copy = nodes => nodes.filter(node => node.type === 'Text')
  .map(node => node.props.children.join('')).join(' ');

function fixture(course, providers, id, { mapInitiallyUnavailable = false, partialBatch = false } = {}) {
  const calls = [];
  let ready = !mapInitiallyUnavailable;
  const mapFor = hole => ({ courseId: 'golfbert-preview-' + id, hole, tee, green, surfaces: shapes });
  const scorecard = {
    id: 'fixture-card', provider: 'GolfCourseAPI',
    tees: [{
      group: 'male', name: 'White',
      holes: [1, 2, 3].map(number => ({ number, par: 4, yards: 380, handicap: number })),
    }],
  };
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: memberId } } } }) },
    functions: { async invoke(endpoint, request) {
      calls.push({ endpoint, body: request.body, timeout: request.timeout });
      const { body } = request;
      if (endpoint === 'soulgolf-scorecard') return { data: { scorecard } };
      if (body.action === 'search') return { data: { courses: ready ? providers : [] } };
      assert.equal(body.courseId, id, 'must request the selected provider layout, including when siblings exist');
      if (body.action === 'hole-map') return { data: mapFor(body.hole) };
      assert.equal(body.action, 'mapped-hole-previews', 'primary scorecard must suppress extra tee-card acquisition');
      const holes = partialBatch ? body.holes.slice(0, 1) : body.holes;
      return { data: {
        courseId: 'golfbert-preview-' + id, previews: holes.map(number => ({ number, map: mapFor(number) })),
      } };
    } },
  };
  const visual = programVisualSource(390, 844, undefined, {
    effects: true, timers: { setInterval: () => 0, setTimeout: () => 0 },
    env: { EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED: 'true', EXPO_PUBLIC_SUPABASE_URL: project },
    supabaseBoundary: { supabase, supabaseProjectUrl: project },
  });
  const { CourseExperience } = visual.load('soulgolf/satellite/CourseExperience.tsx');
  const props = {
    course, map: null,
    onBack() {}, targetMemberScope: memberId,
    currentMember: () => memberId, memberSessionCurrent: () => true,
  };
  async function settle() {
    let nodes;
    for (let tick = 0; tick < 12; tick++) {
      nodes = walk(visual.expand({ type: CourseExperience, props }));
      visual.flushEffects();
      await new Promise(resolve => setImmediate(resolve));
    }
    return nodes;
  }
  return { calls, settle, enableMaps() { ready = true; } };
}

test('every verified scorecard can resolve hole imagery independently of tee-card fallback', async () => {
  const examples = [
    {
      course: { key: 'ridge', name: 'Redwood Ridge Golf Club', city: 'Oakridge', state: 'OR', zip: '97463' },
      providers: [{ id: 87034, label: 'Redwood Ridge Golf Club', city: 'Oakridge', state: 'OR', zip: '97463' }],
      id: 87034,
    },
    {
      course: { key: 'harbor', name: 'Harbor View At Bay Club', city: 'Rockport', state: 'ME', zip: '04856' },
      providers: [
        { id: 96128, label: 'Bay Club (Tidal course)', city: 'Rockport', state: 'ME', zip: '04856' },
        { id: 39478, label: 'Bay Club (Harbor View course)', city: 'Rockport', state: 'ME', zip: '04856' },
      ],
      id: 39478,
    },
  ];
  for (const { course, providers, id } of examples) {
    const { calls, settle } = fixture(course, providers, id, { partialBatch: true });
    const list = await settle();
    assert.ok(list.some(node => node.props?.accessibilityLabel === 'Hole 1 map thumbnail · Golfbert'));
    assert.ok(list.some(node => node.props?.accessibilityLabel === 'Hole 2 map thumbnail · Golfbert'));
    assert.ok(list.some(node => node.props?.accessibilityLabel === 'Choose a tee box'));
    assert.equal(calls.filter(({ body }) => body.action === 'search').length, 1);
    assert.ok(calls.every(({ timeout }) => Number.isFinite(timeout) && timeout > 0));
    list.find(node => node.props?.testID === 'hole-row-1').props.onPress();
    const detail = await settle();
    assert.ok(detail.some(node => node.props?.testID === 'golfbert-hole-diagram'));
    assert.match(copy(detail), /380 yd/);
    assert.doesNotMatch(copy(detail), /Loading hole imagery|Hole imagery is unavailable/);
    assert.ok(!calls.some(({ body }) => body.action === 'hole-map'), 'detail reuses the thumbnail preview');
  }
});

test('missing imagery finishes loading and a retry can find the exact course', async () => {
  const course = { key: 'mesa', name: 'Silver Mesa Golf Club', city: 'Mesa', state: 'AZ', zip: '85201' };
  const providers = [{ id: 75862, label: course.name, city: course.city, state: course.state, zip: course.zip }];
  const check = fixture(course, providers, 75862, { mapInitiallyUnavailable: true });
  const list = await check.settle();
  list.find(node => node.props?.testID === 'hole-row-1').props.onPress();
  const detail = await check.settle();
  assert.match(copy(detail), /Hole imagery is unavailable/);
  assert.doesNotMatch(copy(detail), /Loading hole imagery/);
  assert.match(copy(detail), /380 yd from tee/);
  check.enableMaps();
  detail.find(node => node.type === 'Pressable' && copy(walk(node)) === 'Retry imagery').props.onPress();
  const refreshed = await check.settle();
  assert.ok(refreshed.some(node => node.props?.testID === 'golfbert-hole-diagram'));
  assert.ok(check.calls.some(({ body }) => body.action === 'hole-map'));
});
