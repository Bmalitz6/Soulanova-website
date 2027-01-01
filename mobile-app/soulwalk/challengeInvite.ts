import {renderSVG} from 'uqr';

export type ChallengeInviteDetails = {
  title: string;
  typeLabel: string;
  metric: 'steps' | 'miles' | 'workouts';
  target: number | null;
  startDate: string;
  endDate: string;
  code: string;
  teamName?: string;
};

const webJoinUrl = 'https://www.soulanova.com/challenges/join#code=';
const legacyJoinUrl = 'com.soulanova.wellness://challenges/join?code=';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function challengeInviteCodeFromLink(url: string | null): string | null {
  const value = url?.trim() ?? '';
  const normalizedUrl = value.toLowerCase();
  const prefix = [webJoinUrl, legacyJoinUrl].find(joinUrl => normalizedUrl.startsWith(joinUrl));
  if (!prefix) return null;
  const code = value.slice(prefix.length);
  return uuid.test(code) ? code.toLowerCase() : null;
}

export function parseChallengeInviteCode(input: string): string | null {
  const code = input.trim();
  return uuid.test(code) ? code.toLowerCase() : challengeInviteCodeFromLink(code);
}

export function challengeInviteLink(code: string): string {
  return webJoinUrl + code;
}

export function challengeInviteQr(code: string): string {
  return renderSVG(challengeInviteLink(code), {border: 4, ecc: 'M', blackColor: '#123C35', whiteColor: '#FFFFFF'});
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

export function challengeInviteDates({startDate, endDate}: ChallengeInviteDetails): string {
  const first = dateFormat.format(new Date(startDate));
  const last = dateFormat.format(new Date(endDate));
  return first === last ? first + ' UTC' : `${first} – ${last} UTC`;
}

export function challengeInviteGoal({metric, target, teamName}: ChallengeInviteDetails): string {
  if (target === null) return teamName ? `Highest team total for ${metric}` : `Most ${metric} wins`;
  const unit = target === 1 ? metric.slice(0, -1) : metric;
  return `Shared goal of ${target.toLocaleString()} ${unit}`;
}

export function challengeInviteMessage(invite: ChallengeInviteDetails): string {
  const team = invite.teamName ? ` on team ${invite.teamName}` : '';
  return [
    `Join ${invite.title}${team} in SoulWalk.`,
    challengeInviteGoal(invite),
    challengeInviteDates(invite),
    '',
    challengeInviteLink(invite.code),
    '',
    'Open Soulanova → SoulWalk → Challenges → Join with a code.',
    invite.code,
  ].join('\n');
}
