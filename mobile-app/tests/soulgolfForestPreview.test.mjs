import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { programVisualSource } from './support/programVisualSource.mjs';

const forest = {
  key: 'forest-directory',
  name: 'Forest Course At Fiddlers Elbow Country Club',
  city: 'Bedminster',
  state: 'NJ',
};
const identity = { provider: 'GolfCourseAPI', id: 'vvg9vsa7' };
const card = {
  courseId: forest.key,
  courseName: forest.name,
  teeName: 'White',
  holes: Array.from({ length: 18 }, (_, index) => ({ number: index + 1, par: 4, yards: 332 })),
};
const walk = tree => Array.isArray(tree) ? tree.flatMap(walk)
  : tree && typeof tree === 'object' ? [tree, ...walk(tree.props?.children)] : [];

test('the verified Forest scorecard shows one distinct aerial per hole in the course list', () => {
  const visual = programVisualSource(390, 844, file => {
    if (file === 'soulgolf/satellite/FallbackScorecard.tsx') {
      return `import React from 'react';
        export const FallbackScorecard = props => React.createElement('ScorecardProbe', props);`;
    }
    return readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  });
  const { CourseExperience } = visual.load('soulgolf/satellite/CourseExperience.tsx');
  const { findReviewedHoleThumbnails } = visual.load('soulgolf/satellite/reviewedHoleThumbnails.ts');
  assert.equal(findReviewedHoleThumbnails({ ...identity, provider: 'Other provider' }), undefined);
  assert.equal(findReviewedHoleThumbnails({ ...identity, id: 'different-layout' }), undefined);
  const props = {
    course: forest, map: null,
    onBack() {}, targetMemberScope: 'member-one',
    currentMember: () => 'member-one', memberSessionCurrent: () => true,
  };
  const render = updated => walk(visual.expand({ type: CourseExperience, props: { ...props, ...updated } }));
  const probe = render().find(node => node.type === 'ScorecardProbe');
  probe.props.onCard(card, undefined, false, identity);
  const nodes = render();
  const thumbnails = nodes.filter(node => node.props?.testID?.startsWith('reviewed-hole-thumbnail-'));
  assert.equal(thumbnails.length, 18);
  thumbnails.forEach((node, index) => {
    assert.equal(node.props.testID, 'reviewed-hole-thumbnail-' + (index + 1));
    const file = node.props.source.__file;
    assert.ok(file.endsWith('/hole_' + String(index + 1).padStart(2, '0') + '.jpg'));
    assert.ok(statSync(file).size > 0);
  });
  assert.ok(!nodes.some(node => node.type === 'NativeGoogleMap'));
  for (const updated of [
    { course: { ...forest, key: 'meadow-directory', name: 'Meadow Course' } },
    { targetMemberScope: 'member-two', currentMember: () => 'member-two' },
  ]) {
    assert.ok(!render(updated).some(node => node.props?.testID?.startsWith('reviewed-hole-thumbnail-')));
  }
});
