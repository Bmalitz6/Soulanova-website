import { identityName } from './courseIdentity';

export function coursePairName(courseName: string) {
  const match = /^(.+?\b(?:golf (?:club|course|country club)|country club))\s+(.+?)(?:\s+course)?$/i.exec(courseName);
  if (!match) return undefined;
  const names = match[2].match(/[a-z0-9]+/gi);
  if (names?.length !== 2 || identityName(names[0]) === identityName(names[1])) return undefined;
  return { facility: match[1], names };
}
