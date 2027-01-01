import assert from 'node:assert/strict';
import test from 'node:test';
import {
  challengeInviteCodeFromLink, challengeInviteDates, challengeInviteGoal, challengeInviteLink,
  challengeInviteMessage, challengeInviteQr, parseChallengeInviteCode,
} from '../soulwalk/challengeInvite.ts';

const code = '3f411dac-8eb2-497f-8ecf-38bebac5c1ad';
const invite = {
  title: 'January steps',
  typeLabel: 'Team vs. Team',
  metric: 'steps',
  target: null,
  startDate: '2027-01-01',
  endDate: '2027-01-07',
  teamName: 'Green',
  code,
};

test('web and existing app links carry the same validated challenge invite code', () => {
  const link = challengeInviteLink(code);
  const previousLink = 'com.soulanova.wellness://challenges/join?code=' + code;
  assert.equal(link, 'https://www.soulanova.com/challenges/join#code=' + code);
  assert.equal(new URL(link).search, '');
  assert.equal(challengeInviteCodeFromLink(link), code);
  assert.equal(challengeInviteCodeFromLink(previousLink), code);
  assert.equal(parseChallengeInviteCode(` ${code.toUpperCase()} `), code);
  assert.equal(parseChallengeInviteCode(link), code);
  assert.equal(parseChallengeInviteCode(previousLink), code);
  assert.equal(challengeInviteCodeFromLink(code), null);
  assert.equal(challengeInviteCodeFromLink(null), null);
  assert.equal(challengeInviteCodeFromLink(link.replace('/join', '/round')), null);
  assert.equal(challengeInviteCodeFromLink(link.replace('www.soulanova.com', 'soulanova.com.example')), null);
  assert.equal(challengeInviteCodeFromLink(link.replace('https:', 'http:')), null);
  assert.equal(challengeInviteCodeFromLink(link.replace('#code=', '?code=')), null);
  assert.equal(parseChallengeInviteCode(link + '&extra=1'), null);
  assert.equal(parseChallengeInviteCode(previousLink + '&extra=1'), null);
  assert.equal(parseChallengeInviteCode('invalid-code'), null);
});

test('team invite art and share text use the selected team code', () => {
  const other = {...invite, teamName: 'Blue', code: 'f5a7e53c-5bf4-4279-9b73-d85331fc8656'};
  const message = challengeInviteMessage(other);
  assert.match(message, /January steps on team Blue/);
  assert.match(message, /Highest team total for steps/);
  assert.ok(message.includes(challengeInviteLink(other.code)));
  assert.ok(!message.includes(invite.code));
  assert.match(challengeInviteQr(other.code), /<svg\b/);
  assert.notEqual(challengeInviteQr(other.code), challengeInviteQr(invite.code));
});

test('a shared mileage card gives the target and challenge dates', () => {
  const goal = {...invite, teamName: undefined, typeLabel: 'Team goal', metric: 'miles', target: 1};
  assert.equal(challengeInviteGoal(goal), 'Shared goal of 1 mile');
  assert.match(challengeInviteDates(goal), /–.*UTC$/);
  assert.doesNotMatch(challengeInviteDates({...goal, endDate: goal.startDate}), /–/);
});
